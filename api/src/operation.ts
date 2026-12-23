import type { Context, Hono } from "hono";
import type { H } from "hono/types";
import type { Database } from "./database.ts";
import { type Problem, PROBLEM_CONTENT_TYPE } from "./problem.ts";
import type { Permission } from "./scope.ts";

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

export const routeOperations = (
  app: Hono,
  { operations, database }: Readonly<
    { operations: ReadonlyArray<Operation>; database: Database }
  >,
): Hono => {
  for (const { method, path, serve } of operations) {
    app.on(method, [path], ...serve(database));
  }
  return app;
};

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
          described,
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
