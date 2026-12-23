import { Scalar } from "@scalar/hono-api-reference";
import { DEMO_SESSION_DURATION } from "./demo-sessions.ts";
import { describePaths } from "./operation.ts";
import { PROBLEM_CONTENT_TYPE } from "./problem.ts";
import { node, PERMISSIONS, ROLES, ticket } from "./schema.ts";
import { VERIFICATION_OUTCOMES } from "./ticket-commands.ts";
import { TICKETS_READ } from "./ticket-operations.ts";
import { V1_DEPRECATION } from "./v1-proxy.ts";
import { V2_OPERATIONS } from "./v2-operations.ts";
import { WRITE_LIMITS } from "./write-limits.ts";

export const DESCRIPTION_PATH = "/v2/openapi.json";
export const REFERENCE_PATH = "/v2/reference";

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

## Demo sessions

The shop-floor app acts as a **member**, a person of the organisation, never with an API key.
\`POST /v2/demo-sessions\` with a member returns a token, valid ${
  DEMO_SESSION_DURATION.total("hours")
} hours, sent as
\`Authorization: Member <token>\`. The member's **role** gives their permissions, and their node
their scope. There is no sign-in: the data is synthetic, and reset every night.

## Incremental sync

\`GET /v2/tickets\` returns the **changes** of the scope, oldest first: tickets and **tombstones**,
each in its latest version. Every page returns a \`next_cursor\`. Send it back as \`?cursor=\` while
\`has_more\` is true, then keep it: the next sync starts from it, and returns only what changed
since.

The promise: **no lost ticket, and never the same ticket version twice**. A ticket changed during
a sync may come back in its newer version, so **upsert by \`id\`**. A tombstone,
\`{ "id", "deleted_at" }\`, means: delete your copy of this ticket.

## Commands

A member acts on a ticket by its commands, named in the words of the shop floor: take it on,
resolve it, record its effectiveness verification. Each one requires \`If-Match\`, the \`ETag\` of
the version the member read: a ticket changed since answers **412** with its current version, and
nothing is done, so no one overwrites a colleague's change without knowing. A command the ticket's
state does not allow answers **409**.

## Limits

The demonstration is public, so its writes, every \`POST\`, are limited: ${
  WRITE_LIMITS["demo session"].writes
} a minute per demo session,
${WRITE_LIMITS.address.writes} per address, and ${WRITE_LIMITS.demonstration.writes} for the whole demonstration. Beyond one of them a write
answers **429**, and does nothing: send it again after the seconds of \`Retry-After\`. Reads are not
limited.

## Errors

Every error is a problem (RFC 9457), \`${PROBLEM_CONTENT_TYPE}\`. Rely on its \`status\`: the
\`title\` and \`detail\` are written for people, and may change.

## Versions

The major version is in the URL. An additive change, such as a new field, ships in v2: ignore the
fields you do not know. v1 is deprecated: see the [migration guide](${V1_DEPRECATION.migrationGuide}).
`;

export const V2_DESCRIPTION = {
  openapi: "3.1.1",
  info: {
    title: "Atelio integration API",
    version: "2",
    description: INTRODUCTION,
  },
  servers: [{ url: "/" }],
  paths: describePaths(V2_OPERATIONS),
  components: {
    securitySchemes: {
      apiKey: { type: "http", scheme: "bearer" },
      demoSession: { type: "http", scheme: "Member" },
    },
    headers: {
      RetryAfter: {
        description:
          "The seconds to wait before the limit of writes accepts one again.",
        schema: { type: "integer", minimum: 1 },
      },
      ETag: {
        description:
          "The version of the ticket: its `updated_at`, quoted. It changes with every change of the ticket. Send it back in `If-None-Match` to read, or `If-Match` to act.",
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
          "description",
          "state",
          "owner_id",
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
          description: {
            type: "string",
            description: "Empty when its report gave none.",
          },
          state: { type: "string", enum: ticket.state.enumValues },
          owner_id: {
            type: ["integer", "null"],
            description: "The member who took it on, if anyone has.",
          },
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
      DemoSessionRequest: {
        type: "object",
        required: ["member_id"],
        properties: { member_id: { type: "integer", minimum: 1 } },
      },
      DemoSession: {
        type: "object",
        required: ["token", "expires_at"],
        properties: {
          token: {
            type: "string",
            description: "Send it as `Authorization: Member <token>`.",
          },
          expires_at: { type: "string", format: "date-time" },
        },
      },
      MembersToPick: {
        type: "object",
        required: ["data"],
        properties: {
          data: {
            type: "array",
            items: { $ref: "#/components/schemas/Member" },
          },
        },
      },
      Lines: {
        type: "object",
        required: ["data"],
        properties: {
          data: {
            type: "array",
            items: {
              type: "object",
              required: ["node_id", "name"],
              properties: {
                node_id: { type: "integer" },
                name: { type: "string" },
              },
            },
          },
        },
      },
      Member: {
        type: "object",
        description:
          "A person of the organisation, attached to one node, with one role.",
        required: ["id", "name", "role", "permissions", "branch"],
        properties: {
          id: { type: "integer" },
          name: { type: "string" },
          role: { type: "string", enum: ROLES },
          permissions: {
            type: "array",
            description: "What their role allows them.",
            items: { type: "string", enum: PERMISSIONS },
          },
          branch: {
            type: "object",
            description: "Their scope: their node and everything beneath it.",
            required: ["node_id", "level", "name"],
            properties: {
              node_id: { type: "integer" },
              level: { type: "string", enum: node.level.enumValues },
              name: { type: "string" },
            },
          },
        },
      },
      CurrentHuddle: {
        type: "object",
        description:
          "What the huddle of the zone reviews today. Each group comes in SQCDP order, then the oldest first.",
        required: [
          "new",
          "stalled",
          "verification_due",
          "deleted",
          "other_count",
          "last_huddle",
          "cursor",
        ],
        properties: {
          new: {
            type: "array",
            description: "Reported since the last huddle.",
            items: { $ref: "#/components/schemas/Ticket" },
          },
          stalled: {
            type: "array",
            description: "Taken on and unchanged for more than 3 days.",
            items: { $ref: "#/components/schemas/Ticket" },
          },
          verification_due: {
            type: "array",
            description: "Resolved for 7 days or more.",
            items: { $ref: "#/components/schemas/Ticket" },
          },
          deleted: {
            type: "array",
            description: "Deleted since the last huddle.",
            items: {
              type: "object",
              required: ["id", "node_id", "category", "title", "deleted_at"],
              properties: {
                id: { type: "integer" },
                node_id: { type: "integer" },
                category: { type: "string", enum: ticket.category.enumValues },
                title: { type: "string" },
                deleted_at: { type: "string", format: "date-time" },
              },
            },
          },
          other_count: {
            type: "integer",
            description: "Every other ticket of the zone.",
          },
          last_huddle: {
            oneOf: [{ $ref: "#/components/schemas/EndedHuddle" }, {
              type: "null",
            }],
            description: "Null before the zone's first huddle.",
          },
          cursor: {
            type: "string",
            description:
              "How far this huddle has read. Send it to end the huddle: the next one starts after it.",
          },
        },
      },
      EndedHuddle: {
        type: "object",
        required: ["ended_at", "ran_by"],
        properties: {
          ended_at: { type: "string", format: "date-time" },
          ran_by: {
            type: "object",
            description: "The team lead who ended it.",
            required: ["id", "name"],
            properties: {
              id: { type: "integer" },
              name: { type: "string" },
            },
          },
        },
      },
      HuddleEndingRequest: {
        type: "object",
        required: ["cursor"],
        properties: {
          cursor: {
            type: "string",
            description: "The `cursor` of `GET /v2/huddles/current`, as is.",
          },
        },
      },
      EffectivenessVerification: {
        type: "object",
        required: ["outcome"],
        properties: {
          outcome: {
            type: "string",
            enum: VERIFICATION_OUTCOMES,
            description:
              "Whether the deviation stayed away: `verified` closes the ticket, `refuted` returns it to taken on.",
          },
        },
      },
      TicketChanged: {
        allOf: [
          { $ref: "#/components/schemas/Problem" },
          {
            type: "object",
            required: ["ticket"],
            properties: {
              ticket: {
                $ref: "#/components/schemas/Ticket",
                description: "Its current version.",
              },
            },
          },
        ],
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
