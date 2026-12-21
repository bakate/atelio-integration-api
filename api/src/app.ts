import { type Context, Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { authenticate, authorize, type Permission } from "./api-keys.ts";
import type { Database } from "./database.ts";
import type { Scope } from "./scope.ts";
import { syncTickets } from "./ticket-sync.ts";

type Authorized = { Variables: { scope: Scope } };

const BEARER_CREDENTIAL = /^Bearer +(\S+)$/i;

/** An error a person can read, as problem details (RFC 9457). */
const problem = (
  context: Context,
  status: 400 | 401 | 403,
  title: string,
  detail: string,
) =>
  context.json({ status, title, detail }, status, {
    "Content-Type": "application/problem+json",
  });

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
      return problem(
        context,
        401,
        "Invalid API key",
        "The API key is missing, unknown or revoked. Send yours in the header `Authorization: Bearer <API key>`.",
      );
    }

    const scope = authorize(apiKey, permission);
    if (scope === undefined) {
      return problem(
        context,
        403,
        "Missing permission",
        `The API key is valid, but lacks the permission \`${permission}\`.`,
      );
    }
    context.set("scope", scope);
    await next();
  });

/** The entry point of the integration API. */
export const createApp = (database: Database) =>
  new Hono()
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
          ? problem(context, 400, "Invalid sync request", result.error)
          : context.json(result.page);
      },
    );
