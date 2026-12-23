import { createFactory } from "hono/factory";
import { DEMO_SESSION_EXPECTED } from "./authentication.ts";
import { requireCredential, requirePermission } from "./guards.ts";
import {
  type CurrentHuddle,
  HUDDLES_RUN,
  readCurrentHuddle,
} from "./huddles.ts";
import { jsonContent, type Operation, problemExample } from "./operation.ts";
import { v2Problems } from "./problem.ts";

const factory = createFactory();

const CURRENT_HUDDLE_EXAMPLE: CurrentHuddle = {
  new: [{
    id: 1042,
    node_id: 58,
    category: "safety",
    title: "Guard rail missing",
    state: "reported",
    reported_at: "2026-12-22T14:12:00Z",
    updated_at: "2026-12-22T14:12:00Z",
  }],
  stalled: [{
    id: 987,
    node_id: 58,
    category: "quality",
    title: "Seal not airtight",
    state: "taken_on",
    reported_at: "2026-12-10T09:30:00Z",
    updated_at: "2026-12-15T11:02:41.250Z",
  }],
  verification_due: [],
  deleted: [{
    id: 1040,
    node_id: 59,
    category: "cost",
    title: "Compressed air leak",
    deleted_at: "2026-12-22T16:40:05.118Z",
  }],
  other_count: 287,
};

const readCurrentHuddleOperation: Operation = {
  method: "GET",
  path: "/v2/huddles/current",
  described: {
    operationId: "readCurrentHuddle",
    summary: "Read what the huddle of the zone reviews today",
    description:
      "Returns, for the member's zone, the tickets reported since its last huddle, the stalled ones (taken on and unchanged for more than 3 days), those whose effectiveness verification is due (resolved for 7 days or more), and those deleted since its last huddle. Each group comes in SQCDP order, safety first, then the oldest first; every other ticket of the zone is only counted. The first huddle of a zone covers the last 7 days.",
    security: [{ demoSession: [HUDDLES_RUN] }],
    responses: {
      "200": {
        description: "What the huddle reviews",
        content: jsonContent("CurrentHuddle", CURRENT_HUDDLE_EXAMPLE),
      },
      "401": problemExample(v2Problems.invalidDemoSession("missing")),
      "403": problemExample(
        v2Problems.missingPermission(HUDDLES_RUN, "demo session"),
      ),
    },
  },
  serve: (database) =>
    factory.createHandlers(
      requireCredential(database, DEMO_SESSION_EXPECTED),
      requirePermission(HUDDLES_RUN),
      async (context) =>
        context.json(
          await readCurrentHuddle(database, {
            scope: context.var.scope,
            now: Temporal.Now.instant(),
          }),
        ),
    ),
};

export const HUDDLE_OPERATIONS = [readCurrentHuddleOperation];
