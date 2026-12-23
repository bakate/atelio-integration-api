import { Hono } from "hono";
import { etag } from "hono/etag";
import { createMiddleware } from "hono/factory";
import { authenticate, type Permission } from "./api-keys.ts";
import { allowTheApp } from "./app-origin.ts";
import type { Database } from "./database.ts";
import { answerProblem, v2Problems } from "./problem.ts";
import {
  DESCRIPTION_PATH,
  REFERENCE_PATH,
  serveReference,
  V2_DESCRIPTION,
} from "./reference.ts";
import { authorize, type Scope } from "./scope.ts";
import { syncTickets } from "./ticket-sync.ts";
import { readTicket, TicketId } from "./tickets.ts";
import {
  traceCompletedSync,
  traceIntegrationClient,
  traceRequest,
} from "./tracing.ts";
import type { Settings } from "./settings.ts";
import { serveV1 } from "./v1-proxy.ts";

type Authorized = { Variables: { scope: Scope } };

const BEARER_CREDENTIAL = /^Bearer +(\S+)$/i;

// The handler receives the scope and not the key, so it cannot query a branch without a permission.
const requirePermission = (database: Database, permission: Permission) =>
  createMiddleware<Authorized>(async (context, next) => {
    const [, key] =
      context.req.header("Authorization")?.match(BEARER_CREDENTIAL) ?? [];
    const apiKey = key ? await authenticate(database, key) : undefined;
    if (!apiKey) {
      context.header("WWW-Authenticate", "Bearer");
      return answerProblem(context, v2Problems.invalidApiKey);
    }
    traceIntegrationClient(apiKey.integrationClient);

    const scope = authorize(apiKey, permission);
    if (scope === undefined) {
      return answerProblem(context, v2Problems.missingPermission(permission));
    }
    context.set("scope", scope);
    await next();
  });

export const createApp = (
  database: Database,
  { v1, appOrigin }: Settings,
) =>
  new Hono()
    .use("/v1/*", traceRequest("v1"))
    .use("/v2/*", traceRequest("v2"))
    .use("/v2/*", allowTheApp(appOrigin))
    .all("/v1/*", serveV1(v1))
    .get(DESCRIPTION_PATH, (context) => context.json(V2_DESCRIPTION))
    .get(REFERENCE_PATH, serveReference)
    .get(
      "/v2/tickets",
      requirePermission(database, "tickets:read"),
      async (context) => {
        const result = await syncTickets(database, {
          scope: context.var.scope,
          query: context.req.query(),
        });
        if ("error" in result) {
          return answerProblem(
            context,
            v2Problems.invalidSyncRequest(result.error),
          );
        }
        if (result.syncDuration) traceCompletedSync(result.syncDuration);
        return context.json(result.page);
      },
    )
    .get(
      "/v2/tickets/:id",
      requirePermission(database, "tickets:read"),
      // The body holds `updated_at`, which a trigger moves on every change (ADR 0007).
      etag(),
      async (context) => {
        const id = TicketId.safeParse(context.req.param("id"));
        const found = id.success
          ? await readTicket(database, {
            scope: context.var.scope,
            id: id.data,
          })
          : undefined;
        if (!found) {
          // Unknown and outside the scope answer alike, so a key cannot learn that a ticket exists.
          return answerProblem(context, v2Problems.unknownTicket);
        }
        return context.json(found, "deleted_at" in found ? 410 : 200);
      },
    );
