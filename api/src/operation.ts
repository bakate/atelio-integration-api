import type { Context, Hono, MiddlewareHandler } from "hono";
import type { H } from "hono/types";
import type { Database } from "./database.ts";
import { type Problem, PROBLEM_CONTENT_TYPE, v2Problems } from "./problem.ts";
import type { Permission } from "./scope.ts";
import { RETRY_AFTER_HEADER, WRITE_LIMITS } from "./write-limits.ts";

export type SecurityScheme = "apiKey" | "demoSession";

/** Any one of them authorizes the call; none at all, and it is public. */
export type Security = ReadonlyArray<
  Readonly<Partial<Record<SecurityScheme, ReadonlyArray<Permission>>>>
>;

/** What the reference says of one operation, in OpenAPI. */
export type OperationDescription = Readonly<{
  operationId: string;
  summary: string;
  description: string;
  security: Security;
  parameters?: ReadonlyArray<unknown>;
  requestBody?: unknown;
  responses: Readonly<Record<`${number}`, unknown>>;
}>;

/**
 * One operation of v2: its route and what the reference says of it, declared together so that no
 * route ships undocumented, and none is documented at another path (ADR 0016).
 */
export type Operation = Readonly<{
  method: "GET" | "POST";
  /** In Hono's syntax: `/v2/tickets/:id`. */
  path: `/v2/${string}`;
  described: OperationDescription;
  serve: (database: Database) => Array<H>;
}>;

// Every write of v2 is limited, and no read (ADR 0021).
const isWrite = (method: Operation["method"]): boolean => method === "POST";

export const routeOperations = (
  app: Hono,
  { operations, database, limitWrites }: Readonly<{
    operations: ReadonlyArray<Operation>;
    database: Database;
    limitWrites: MiddlewareHandler;
  }>,
): Hono => {
  for (const { method, path, serve } of operations) {
    const limits = isWrite(method) ? [limitWrites] : [];
    app.on(method, [path], ...limits, ...serve(database));
  }
  return app;
};

const describeLimitedWrite = (
  described: OperationDescription,
): OperationDescription => ({
  ...described,
  responses: {
    ...described.responses,
    "429": {
      ...problemExample(
        v2Problems.tooManyWrites("address", WRITE_LIMITS.address),
      ),
      headers: {
        [RETRY_AFTER_HEADER]: { $ref: "#/components/headers/RetryAfter" },
      },
    },
  },
});

const openApiPath = (path: string): string => path.replace(/:(\w+)/g, "{$1}");

export const describePaths = (operations: ReadonlyArray<Operation>) =>
  Object.fromEntries(
    Map.groupBy(operations, ({ path }) => openApiPath(path)).entries().map((
      [path, sharing],
    ) => [
      path,
      Object.fromEntries(
        sharing.map(({ method, described }) => [
          method.toLowerCase(),
          isWrite(method) ? describeLimitedWrite(described) : described,
        ]),
      ),
    ]),
  );

export const problemExample = (problem: Problem) => ({
  description: problem.title,
  content: {
    [PROBLEM_CONTENT_TYPE]: {
      schema: { $ref: "#/components/schemas/Problem" },
      example: problem,
    },
  },
});

export const jsonContent = (schema: string, example: unknown) => ({
  "application/json": {
    schema: { $ref: `#/components/schemas/${schema}` },
    example,
  },
});

export const readJson = async (context: Context): Promise<unknown> => {
  try {
    return await context.req.json();
  } catch {
    return undefined;
  }
};
