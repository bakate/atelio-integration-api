import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import {
  type Authenticated,
  authenticateRequest,
  type Refusal,
} from "./authentication.ts";
import type { Database } from "./database.ts";
import { answerProblem, v2Problems } from "./problem.ts";
import { authorize, type Permission, type Scope } from "./scope.ts";
import { traceIntegrationClient } from "./tracing.ts";

type Authorized = { Variables: { scope: Scope } };
type Identified = { Variables: { authenticated: Authenticated } };

const answerRefusal = (context: Context, { problem, challenge }: Refusal) => {
  context.header("WWW-Authenticate", challenge);
  return answerProblem(context, problem);
};

export const requireCredential = (database: Database, expected: Refusal) =>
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
export const requirePermission = (permission: Permission) =>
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
