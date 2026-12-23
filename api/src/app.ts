import type { Context } from "hono";
import { Hono } from "hono";
import { etag } from "hono/etag";
import { createMiddleware } from "hono/factory";
import { allowTheApp } from "./app-origin.ts";
import {
  API_KEY_EXPECTED,
  type Authenticated,
  authenticateRequest,
  DEMO_SESSION_EXPECTED,
  type Refusal,
} from "./authentication.ts";
import type { Database } from "./database.ts";
import { DemoSessionRequest, issueDemoSession } from "./demo-sessions.ts";
import { describeMember, listMembersToPick } from "./members.ts";
import { answerProblem, v2Problems } from "./problem.ts";
import {
  DESCRIPTION_PATH,
  REFERENCE_PATH,
  serveReference,
  V2_DESCRIPTION,
} from "./reference.ts";
import { authorize, type Permission, type Scope } from "./scope.ts";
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
type Identified = { Variables: { authenticated: Authenticated } };

const answerRefusal = (context: Context, { problem, challenge }: Refusal) => {
  context.header("WWW-Authenticate", challenge);
  return answerProblem(context, problem);
};

const requireCredential = (database: Database, expected: Refusal) =>
  createMiddleware<Identified>(async (context, next) => {
    const authentication = await authenticateRequest(database, {
      authorization: context.req.header("Authorization"),
      now: Temporal.Now.instant(),
    });
    if (authentication.outcome === "missing") {
      return answerRefusal(context, expected);
    }
    if (authentication.outcome === "refused") {
      return answerRefusal(context, authentication);
    }
    const { authenticated } = authentication;
    if (authenticated.credential === "API key") {
      traceIntegrationClient(authenticated.apiKey.integrationClient);
    }
    context.set("authenticated", authenticated);
    await next();
  });

// The handler receives the scope and not the credential, so it cannot query a branch without a
// permission.
const requirePermission = (permission: Permission) =>
  createMiddleware<Identified & Authorized>(async (context, next) => {
    const { caller, credential } = context.var.authenticated;
    const scope = authorize(caller, permission);
    if (scope === undefined) {
      return answerProblem(
        context,
        v2Problems.missingPermission(permission, credential),
      );
    }
    context.set("scope", scope);
    await next();
  });

const readJson = async (context: Context): Promise<unknown> => {
  try {
    return await context.req.json();
  } catch {
    return undefined;
  }
};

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
    .get("/v2/members", async (context) =>
      context.json({
        data: (await listMembersToPick(database)).map(describeMember),
      }))
    .post("/v2/demo-sessions", async (context) => {
      const request = DemoSessionRequest.safeParse(await readJson(context));
      if (!request.success) {
        return answerProblem(context, v2Problems.invalidDemoSessionRequest);
      }
      const issued = await issueDemoSession(database, {
        memberId: request.data.member_id,
        now: Temporal.Now.instant(),
      });
      if (issued.outcome === "unknown member") {
        return answerProblem(context, v2Problems.unknownMember);
      }
      return context.json({
        token: issued.token,
        expires_at: issued.expiresAt.toString(),
      }, 201);
    })
    .get(
      "/v2/me",
      requireCredential(database, DEMO_SESSION_EXPECTED),
      (context) => {
        const { authenticated } = context.var;
        return authenticated.credential === "demo session"
          ? context.json(describeMember(authenticated.member))
          : answerProblem(context, v2Problems.notAMember);
      },
    )
    .get(
      "/v2/tickets",
      requireCredential(database, API_KEY_EXPECTED),
      requirePermission("tickets:read"),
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
      requireCredential(database, API_KEY_EXPECTED),
      requirePermission("tickets:read"),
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
