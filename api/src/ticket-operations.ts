import { createFactory } from "hono/factory";
import { API_KEY_EXPECTED } from "./authentication.ts";
import type { Database } from "./database.ts";
import { requireCredential, requirePermission } from "./guards.ts";
import {
  jsonContent,
  type Operation,
  problemExample,
  type Security,
} from "./operation.ts";
import { answerProblem, PROBLEM_CONTENT_TYPE, v2Problems } from "./problem.ts";
import type { Permission } from "./scope.ts";
import {
  DEFAULT_LIMIT,
  MAXIMUM_LIMIT,
  SYNC_REQUEST_ERRORS,
  syncTickets,
} from "./ticket-sync.ts";
import {
  readTicket,
  type Ticket,
  TicketId,
  type Tombstone,
} from "./tickets.ts";
import { versionTag } from "./ticket-version.ts";
import { traceCompletedSync } from "./tracing.ts";

const factory = createFactory();

export const TICKETS_READ: Permission = "tickets:read";

export const TICKET_EXAMPLE: Ticket = {
  id: 1042,
  node_id: 57,
  category: "safety",
  title: "Guard rail missing",
  description: "Beside the palletiser.",
  state: "taken_on",
  owner_id: 12,
  reported_at: "2026-11-03T07:42:00Z",
  updated_at: "2026-11-04T13:05:12.418Z",
};

export const TOMBSTONE_EXAMPLE: Tombstone = {
  id: 977,
  deleted_at: "2026-11-05T09:12:44.031Z",
};

const AUTHORIZATION_PROBLEMS = {
  "401": {
    ...problemExample(v2Problems.invalidApiKey),
    headers: {
      "WWW-Authenticate": {
        description:
          "`Bearer`, the scheme of the API key, or `Member`, that of a demo session.",
        schema: { type: "string" },
      },
    },
  },
  "403": problemExample(v2Problems.missingPermission(TICKETS_READ, "API key")),
};

const REQUIRES_TICKETS_READ: Security = [
  { apiKey: [TICKETS_READ] },
  { demoSession: [TICKETS_READ] },
];

const readTickets = (database: Database) =>
  [
    requireCredential(database, API_KEY_EXPECTED),
    requirePermission(TICKETS_READ),
  ] as const;

const syncTicketsOperation: Operation = {
  method: "GET",
  path: "/v2/tickets",
  described: {
    operationId: "syncTickets",
    summary: "Sync the tickets of the scope",
    description:
      "Returns the next page of changes in the scope: tickets and tombstones, from the oldest change to the latest. Send `updated_after` to start a sync from a time, `cursor` to continue one, or neither to start from the beginning; never both.",
    security: REQUIRES_TICKETS_READ,
    parameters: [
      {
        name: "updated_after",
        in: "query",
        description:
          "Starts a sync with the changes strictly after this time, in ISO 8601 with its offset. In a URL, write the `+` of an offset as `%2B`.",
        schema: { type: "string", format: "date-time" },
        example: "2026-12-01T00:00:00Z",
      },
      {
        name: "cursor",
        in: "query",
        description:
          "Continues a sync, or starts the next one, from the `next_cursor` of a previous page, sent exactly as it was returned. It is opaque, and tied to the scope of the key it was returned to.",
        schema: { type: "string" },
      },
      {
        name: "limit",
        in: "query",
        description: "The number of changes in a page.",
        schema: {
          type: "integer",
          minimum: 1,
          maximum: MAXIMUM_LIMIT,
          default: DEFAULT_LIMIT,
        },
      },
    ],
    responses: {
      "200": {
        description: "A page of changes",
        content: jsonContent("SyncPage", {
          data: [TICKET_EXAMPLE, TOMBSTONE_EXAMPLE],
          next_cursor:
            "WzIsIjIwMjYtMTEtMDVUMDk6MTI6NDQuMDMxWiIsOTc3XQ.5991e72f8a4c9492",
          has_more: true,
        }),
      },
      "400": {
        description: v2Problems.invalidSyncRequest("").title,
        content: {
          [PROBLEM_CONTENT_TYPE]: {
            schema: { $ref: "#/components/schemas/Problem" },
            examples: Object.fromEntries(
              Object.entries(SYNC_REQUEST_ERRORS).map((
                [reason, detail],
              ) => [reason, {
                value: v2Problems.invalidSyncRequest(detail),
              }]),
            ),
          },
        },
      },
      ...AUTHORIZATION_PROBLEMS,
    },
  },
  serve: (database) =>
    factory.createHandlers(...readTickets(database), async (context) => {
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
    }),
};

const readTicketOperation: Operation = {
  method: "GET",
  path: "/v2/tickets/:id",
  described: {
    operationId: "readTicket",
    summary: "Read one ticket",
    description:
      "Returns one ticket of the scope by its `id`, with an `ETag`. Send it back in `If-None-Match` to learn, with a 304 and no body, that the ticket has not changed. A deleted ticket answers 410 with its tombstone.",
    security: REQUIRES_TICKETS_READ,
    parameters: [
      {
        name: "id",
        in: "path",
        required: true,
        schema: { type: "integer", minimum: 1 },
        example: TICKET_EXAMPLE.id,
      },
      {
        name: "If-None-Match",
        in: "header",
        description: "The `ETag` of the version you hold.",
        schema: { type: "string" },
      },
    ],
    responses: {
      "200": {
        description: "The ticket",
        headers: { ETag: { $ref: "#/components/headers/ETag" } },
        content: jsonContent("Ticket", TICKET_EXAMPLE),
      },
      "304": {
        description:
          "Not modified: the ticket is still the version of `If-None-Match`",
        headers: { ETag: { $ref: "#/components/headers/ETag" } },
      },
      ...AUTHORIZATION_PROBLEMS,
      "404": problemExample(v2Problems.unknownTicket),
      "410": {
        description: "The ticket was deleted: its tombstone",
        headers: { ETag: { $ref: "#/components/headers/ETag" } },
        content: jsonContent("Tombstone", TOMBSTONE_EXAMPLE),
      },
    },
  },
  serve: (database) =>
    factory.createHandlers(
      ...readTickets(database),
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
        const tag = versionTag(found);
        context.header("ETag", tag);
        if (context.req.header("If-None-Match") === tag) {
          return context.body(null, 304);
        }
        return context.json(found, "deleted_at" in found ? 410 : 200);
      },
    ),
};

export const TICKET_OPERATIONS = [syncTicketsOperation, readTicketOperation];
