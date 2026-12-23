import { createFactory } from "hono/factory";
import { z } from "zod";
import { DEMO_SESSION_EXPECTED } from "./authentication.ts";
import { requireCredential, requirePermission } from "./guards.ts";
import {
  type CurrentHuddle,
  type EndedHuddle,
  endHuddle,
  type HuddleEnding,
  HUDDLES_RUN,
  readCurrentHuddle,
} from "./huddles.ts";
import {
  jsonContent,
  type Operation,
  problemExample,
  readJson,
} from "./operation.ts";
import { answerProblem, v2Problems } from "./problem.ts";

const factory = createFactory();

const ENDED_HUDDLE_EXAMPLE: EndedHuddle = {
  ended_at: "2026-12-22T08:30:00Z",
  ran_by: { id: 12, name: "Camille Martin" },
};

const CURSOR_EXAMPLE =
  "WzU3LCIyMDI2LTEyLTIyVDE0OjEyOjAwWiIsMTA0Ml0.3f1c9a0b7d2e4c58";

const CURRENT_HUDDLE_EXAMPLE: CurrentHuddle = {
  new: [{
    id: 1042,
    node_id: 58,
    category: "safety",
    title: "Guard rail missing",
    description: "",
    state: "reported",
    owner_id: null,
    reported_at: "2026-12-22T14:12:00Z",
    updated_at: "2026-12-22T14:12:00Z",
  }],
  stalled: [{
    id: 987,
    node_id: 58,
    category: "quality",
    title: "Seal not airtight",
    description: "",
    state: "taken_on",
    owner_id: 12,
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
  last_huddle: ENDED_HUDDLE_EXAMPLE,
  cursor: CURSOR_EXAMPLE,
};

const HuddleEndingRequest = z.object({ cursor: z.string() });

type Ended = Extract<HuddleEnding, { huddle: EndedHuddle }>;

export const HUDDLE_ENDING_ERRORS = {
  "missing":
    'Send the cursor of the huddle being ended, as `GET /v2/huddles/current` returned it: `{ "cursor": "<cursor>" }`.',
  "malformed":
    "The cursor is malformed or was changed. Send the `cursor` of `GET /v2/huddles/current` exactly as it was returned.",
  "from another scope":
    "The cursor was read by the huddle of another branch. Read the huddle of yours again, then end it.",
  "ahead":
    "The cursor is ahead of every change of the zone. Send the `cursor` of `GET /v2/huddles/current` exactly as it was returned.",
} as const satisfies Record<
  "missing" | Exclude<HuddleEnding["outcome"], Ended["outcome"]>,
  string
>;

const ENDING_STATUSES = {
  "ended": 201,
  "nothing new": 200,
} as const satisfies Record<Ended["outcome"], number>;

const isEnded = (ending: HuddleEnding): ending is Ended =>
  ending.outcome === "ended" || ending.outcome === "nothing new";

const readCurrentHuddleOperation: Operation = {
  method: "GET",
  path: "/v2/huddles/current",
  described: {
    operationId: "readCurrentHuddle",
    summary: "Read what the huddle of the zone reviews today",
    description:
      "Returns, for the member's zone, the tickets reported since its last huddle, the stalled ones (taken on and unchanged for more than 3 days), those whose effectiveness verification is due (resolved for 7 days or more), and those deleted since its last huddle. Each group comes in SQCDP order, safety first, then the oldest first; every other ticket of the zone is only counted. The first huddle of a zone covers the last 7 days. It also says when the last huddle ended and who ran it, and returns the cursor to end this one with.",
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

const endHuddleOperation: Operation = {
  method: "POST",
  path: "/v2/huddles/current/end",
  described: {
    operationId: "endHuddle",
    summary: "End the huddle of the zone",
    description:
      "Records that the member ran the huddle, when it ended, and the cursor it read up to, so that the next huddle of the zone, on any device and run by any of its team leads, starts from there. Send the `cursor` of `GET /v2/huddles/current`. A cursor that goes no further than the last huddle's records nothing new, and answers that huddle.",
    security: [{ demoSession: [HUDDLES_RUN] }],
    requestBody: {
      required: true,
      content: jsonContent("HuddleEndingRequest", { cursor: CURSOR_EXAMPLE }),
    },
    responses: {
      "200": {
        description: "Nothing new since the last huddle, which it returns",
        content: jsonContent("EndedHuddle", ENDED_HUDDLE_EXAMPLE),
      },
      "201": {
        description: "The huddle, ended",
        content: jsonContent("EndedHuddle", ENDED_HUDDLE_EXAMPLE),
      },
      "400": problemExample(
        v2Problems.invalidHuddleEnding(HUDDLE_ENDING_ERRORS.malformed),
      ),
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
      async (context) => {
        const { authenticated, scope } = context.var;
        // No API key holds huddles:run, so only a member gets here.
        if (authenticated.credential !== "demo session") {
          return answerProblem(context, v2Problems.notAMember);
        }
        const request = HuddleEndingRequest.safeParse(await readJson(context));
        if (!request.success) {
          return answerProblem(
            context,
            v2Problems.invalidHuddleEnding(HUDDLE_ENDING_ERRORS.missing),
          );
        }
        const ending = await endHuddle(database, {
          scope,
          ranBy: authenticated.member,
          cursor: request.data.cursor,
          now: Temporal.Now.instant(),
        });
        return isEnded(ending)
          ? context.json(ending.huddle, ENDING_STATUSES[ending.outcome])
          : answerProblem(
            context,
            v2Problems.invalidHuddleEnding(
              HUDDLE_ENDING_ERRORS[ending.outcome],
            ),
          );
      },
    ),
};

export const HUDDLE_OPERATIONS = [
  readCurrentHuddleOperation,
  endHuddleOperation,
];
