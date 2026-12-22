import { Hono } from "hono";
import { etag } from "hono/etag";
import { createMiddleware } from "hono/factory";
import { authenticate, authorize, type Permission } from "./api-keys.ts";
import type { Database } from "./database.ts";
import { answerProblem } from "./problem.ts";
import type { Scope } from "./scope.ts";
import { syncTickets } from "./ticket-sync.ts";
import { readTicket, TicketId } from "./tickets.ts";
import { serveV1, type V1Service } from "./v1-proxy.ts";

type Authorized = { Variables: { scope: Scope } };

const BEARER_CREDENTIAL = /^Bearer +(\S+)$/i;

/**
 * Authenticates the API key, then authorizes it. The handler receives the scope and not the key, so
 * it cannot query a branch without having asked for a permission.
 */
const requirePermission = (database: Database, permission: Permission) =>
  createMiddleware<Authorized>(async (context, next) => {
    const [, key] =
      context.req.header("Authorization")?.match(BEARER_CREDENTIAL) ?? [];
    const apiKey = key ? await authenticate(database, key) : undefined;
    if (!apiKey) {
      context.header("WWW-Authenticate", "Bearer");
      return answerProblem(context, {
        status: 401,
        title: "Invalid API key",
        detail:
          "The API key is missing, unknown or revoked. Send yours in the header `Authorization: Bearer <API key>`.",
      });
    }

    const scope = authorize(apiKey, permission);
    if (scope === undefined) {
      return answerProblem(context, {
        status: 403,
        title: "Missing permission",
        detail:
          `The API key is valid, but lacks the permission \`${permission}\`.`,
      });
    }
    context.set("scope", scope);
    await next();
  });

/** The entry point of the integration API. */
export const createApp = (database: Database, v1: V1Service) =>
  new Hono()
    .all("/v1/*", serveV1(v1))
    .get(
      "/v2/tickets",
      requirePermission(database, "tickets:read"),
      async (context) => {
        const result = await syncTickets(
          database,
          context.var.scope,
          context.req.query(),
        );
        return "error" in result
          ? answerProblem(context, {
            status: 400,
            title: "Invalid sync request",
            detail: result.error,
          })
          : context.json(result.page);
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
          return answerProblem(context, {
            status: 404,
            title: "Unknown ticket",
            detail: "No ticket has this id in the scope of the API key.",
          });
        }
        return context.json(found, "deleted_at" in found ? 410 : 200);
      },
    );
