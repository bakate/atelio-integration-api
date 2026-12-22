import { Scalar } from "@scalar/hono-api-reference";
import { type Problem, PROBLEM_CONTENT_TYPE, v2Problems } from "./problem.ts";
import type { Permission } from "./api-keys.ts";
import { ticket } from "./schema.ts";
import type { Ticket, Tombstone } from "./tickets.ts";
import {
  DEFAULT_LIMIT,
  MAXIMUM_LIMIT,
  SYNC_REQUEST_ERRORS,
} from "./ticket-sync.ts";
import { V1_DEPRECATION } from "./v1-proxy.ts";

export const DESCRIPTION_PATH = "/v2/openapi.json";
export const REFERENCE_PATH = "/v2/reference";

const TICKETS_READ: Permission = "tickets:read";

const INTRODUCTION = `
The integration API of Atelio, a fictional Lean shop-floor platform: every organisation, site and
ticket it serves is synthetic. It lets an integration client, such as the job that feeds a BI,
copy the tickets of its branch of the site hierarchy, and keep its copy up to date.

## Authentication and scope

Each integration client has its own **API key**, shown once when it is issued. Send it in every
call: \`Authorization: Bearer <API key>\`.

A key carries **permissions**, what it may do (\`${TICKETS_READ}\` for every call here), and a
**scope**, the node of the site hierarchy whose branch it may read: an organisation, a division, a
site, a zone or a line, and everything beneath it. A ticket outside the scope answers as if it did
not exist.

A missing, unknown or revoked key answers **401**; a valid key without the permission, **403**.

## Incremental sync

\`GET /v2/tickets\` returns the **changes** of the scope, oldest first: tickets and **tombstones**,
each in its latest version. Every page returns a \`next_cursor\`. Send it back as \`?cursor=\` while
\`has_more\` is true, then keep it: the next sync starts from it, and returns only what changed
since.

The promise: **no lost ticket, and never the same ticket version twice**. A ticket changed during
a sync may come back in its newer version, so **upsert by \`id\`**. A tombstone,
\`{ "id", "deleted_at" }\`, means: delete your copy of this ticket.

## Errors

Every error is a problem (RFC 9457), \`${PROBLEM_CONTENT_TYPE}\`. Rely on its \`status\`: the
\`title\` and \`detail\` are written for people, and may change.

## Versions

The major version is in the URL. An additive change, such as a new field, ships in v2: ignore the
fields you do not know. v1 is deprecated: see the [migration guide](${V1_DEPRECATION.migrationGuide}).
`;

const problemExample = (problem: Problem) => ({
  description: problem.title,
  content: {
    [PROBLEM_CONTENT_TYPE]: {
      schema: { $ref: "#/components/schemas/Problem" },
      example: problem,
    },
  },
});

const jsonContent = (schema: string, example: unknown) => ({
  "application/json": {
    schema: { $ref: `#/components/schemas/${schema}` },
    example,
  },
});

const TICKET_EXAMPLE: Ticket = {
  id: 1042,
  node_id: 57,
  category: "safety",
  title: "Guard rail missing",
  state: "taken_on",
  reported_at: "2026-11-03T07:42:00Z",
  updated_at: "2026-11-04T13:05:12.418Z",
};

const TOMBSTONE_EXAMPLE: Tombstone = {
  id: 977,
  deleted_at: "2026-11-05T09:12:44.031Z",
};

const AUTHORIZATION_PROBLEMS = {
  "401": {
    ...problemExample(v2Problems.invalidApiKey),
    headers: {
      "WWW-Authenticate": {
        description: "`Bearer`: the scheme of the API key.",
        schema: { type: "string" },
      },
    },
  },
  "403": problemExample(v2Problems.missingPermission(TICKETS_READ)),
};

const REQUIRES_TICKETS_READ = [{ apiKey: [TICKETS_READ] }];

export const V2_DESCRIPTION = {
  openapi: "3.1.1",
  info: {
    title: "Atelio integration API",
    version: "2",
    description: INTRODUCTION,
  },
  servers: [{ url: "/" }],
  paths: {
    "/v2/tickets": {
      get: {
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
    },
    "/v2/tickets/{id}": {
      get: {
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
    },
  },
  components: {
    securitySchemes: {
      apiKey: { type: "http", scheme: "bearer" },
    },
    headers: {
      ETag: {
        description:
          "The version of the answer. It changes with every change of the ticket.",
        schema: { type: "string" },
      },
    },
    schemas: {
      Ticket: {
        type: "object",
        description:
          "The record that follows one deviation from its report to its closure.",
        required: [
          "id",
          "node_id",
          "category",
          "title",
          "state",
          "reported_at",
          "updated_at",
        ],
        properties: {
          id: { type: "integer" },
          node_id: {
            type: "integer",
            description: "The lowest node of the site hierarchy it concerns.",
          },
          category: {
            type: "string",
            enum: ticket.category.enumValues,
            description: "Its SQCDP category.",
          },
          title: { type: "string" },
          state: { type: "string", enum: ticket.state.enumValues },
          reported_at: { type: "string", format: "date-time" },
          updated_at: {
            type: "string",
            format: "date-time",
            description: "Moves with every change.",
          },
        },
      },
      Tombstone: {
        type: "object",
        description:
          "What remains of a deleted ticket: delete your copy. You may receive the tombstone of a ticket you never had: ignore it.",
        required: ["id", "deleted_at"],
        properties: {
          id: { type: "integer" },
          deleted_at: { type: "string", format: "date-time" },
        },
      },
      SyncPage: {
        type: "object",
        required: ["data", "next_cursor", "has_more"],
        properties: {
          data: {
            type: "array",
            description:
              "Tickets and tombstones, from the oldest change to the latest. `deleted_at` tells a tombstone from a ticket.",
            items: {
              oneOf: [
                { $ref: "#/components/schemas/Ticket" },
                { $ref: "#/components/schemas/Tombstone" },
              ],
            },
          },
          next_cursor: {
            type: "string",
            description:
              "Where to continue from or, once `has_more` is false, where the next sync starts. Keep it.",
          },
          has_more: {
            type: "boolean",
            description: "Whether to ask for the next page now.",
          },
        },
      },
      Problem: {
        type: "object",
        description: "RFC 9457. Rely on the `status`.",
        required: ["status", "title", "detail"],
        properties: {
          status: { type: "integer" },
          title: { type: "string" },
          detail: { type: "string" },
        },
      },
    },
  },
} as const;

export const serveReference = Scalar({
  url: DESCRIPTION_PATH,
  pageTitle: "Atelio integration API v2",
});
