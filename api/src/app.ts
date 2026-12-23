import { Hono } from "hono";
import { allowTheApp } from "./app-origin.ts";
import type { Database } from "./database.ts";
import { routeOperations } from "./operation.ts";
import {
  DESCRIPTION_PATH,
  REFERENCE_PATH,
  serveReference,
  V2_DESCRIPTION,
} from "./reference.ts";
import type { Settings } from "./settings.ts";
import { traceRequest } from "./tracing.ts";
import { V2_OPERATIONS } from "./v2-operations.ts";
import { serveV1 } from "./v1-proxy.ts";
import { limitWrites } from "./write-limits.ts";

export const createApp = (
  database: Database,
  { v1, appOrigin, clock }: Settings,
) =>
  routeOperations(
    new Hono()
      .use("/v1/*", traceRequest("v1"))
      .use("/v2/*", traceRequest("v2"))
      .use("/v2/*", allowTheApp(appOrigin))
      .all("/v1/*", serveV1(v1))
      .get(DESCRIPTION_PATH, (context) => context.json(V2_DESCRIPTION))
      .get(REFERENCE_PATH, serveReference),
    { operations: V2_OPERATIONS, database, limitWrites: limitWrites(clock) },
  );
