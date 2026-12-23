import type { Context } from "hono";
import type { Credential } from "./authentication.ts";
import type { DemoSessionAuthentication } from "./demo-sessions.ts";
import { IDEMPOTENCY_KEYS_KEPT_FOR } from "./reports.ts";
import type { Permission } from "./scope.ts";
import type { TicketCommand, TicketState } from "./ticket-commands.ts";
import type { Ticket } from "./tickets.ts";
import type { LimitedBy, WriteLimit } from "./write-limits.ts";

export type Problem = Readonly<{
  status: 400 | 401 | 403 | 404 | 409 | 412 | 422 | 428 | 429 | 502 | 504;
  title: string;
  detail: string;
}>;

// RFC 9457.
export const PROBLEM_CONTENT_TYPE = "application/problem+json";

export const answerProblem = (context: Context, problem: Problem) =>
  context.json(problem, problem.status, {
    "Content-Type": PROBLEM_CONTENT_TYPE,
  });

const DEMO_SESSION_ERRORS = {
  "missing":
    "Send a demo session in the header `Authorization: Member <token>`. Open one with `POST /v2/demo-sessions`.",
  "malformed":
    "The demo session was not signed by Atelio, or was changed. Open a new one with `POST /v2/demo-sessions`.",
  "expired":
    "The demo session expired. Open a new one with `POST /v2/demo-sessions`.",
  "of an unknown member":
    "The member of the demo session no longer exists: the demonstration's data is reset every night. Pick a member again.",
} as const satisfies Record<
  Exclude<DemoSessionAuthentication["outcome"], "authenticated"> | "missing",
  string
>;

const WRITE_LIMIT_HOLDERS = {
  "demo session": "This demo session",
  "address": "Your address",
  "demonstration": "The whole demonstration",
} as const satisfies Record<LimitedBy, string>;

const PERMISSION_HOLDERS = {
  "API key": "The API key is valid, but lacks",
  "demo session": "The member's role lacks",
} as const satisfies Record<Credential, string>;

const STATE_NAMES = {
  reported: "reported",
  taken_on: "taken on",
  resolved: "resolved",
  closed: "closed",
} as const satisfies Record<TicketState, string>;

const COMMAND_NAMES = {
  "take on": "taking it on",
  "resolve": "resolving it",
  "verify, verified": "recording its effectiveness verification",
  "verify, refuted": "recording its effectiveness verification",
} as const satisfies Record<TicketCommand, string>;

export const v2Problems = {
  invalidSyncRequest: (detail: string): Problem => ({
    status: 400,
    title: "Invalid sync request",
    detail,
  }),
  invalidHuddleEnding: (detail: string): Problem => ({
    status: 400,
    title: "Invalid huddle ending",
    detail,
  }),
  invalidApiKey: {
    status: 401,
    title: "Invalid API key",
    detail:
      "The API key is missing, unknown or revoked. Send yours in the header `Authorization: Bearer <API key>`.",
  },
  invalidDemoSession: (
    reason: keyof typeof DEMO_SESSION_ERRORS,
  ): Problem => ({
    status: 401,
    title: "Invalid demo session",
    detail: DEMO_SESSION_ERRORS[reason],
  }),
  invalidDemoSessionRequest: {
    status: 400,
    title: "Invalid demo session request",
    detail: 'Send the member to act as: `{ "member_id": <id> }`.',
  },
  missingPermission: (
    permission: Permission,
    credential: Credential,
  ): Problem => ({
    status: 403,
    title: "Missing permission",
    detail: `${
      PERMISSION_HOLDERS[credential]
    } the permission \`${permission}\`.`,
  }),
  notAMember: {
    status: 403,
    title: "Not a member",
    detail:
      "Only a demo session identifies a member. An API key identifies an integration client, never a person.",
  },
  unknownMember: {
    status: 404,
    title: "Unknown member",
    detail: "No member has this id.",
  },
  missingIdempotencyKey: {
    status: 400,
    title: "Missing idempotency key",
    detail:
      "Send a UUID in the header `Idempotency-Key`: create it with the draft of the report, and send the same one each time you send that report again.",
  },
  invalidReport: (detail: string): Problem => ({
    status: 422,
    title: "Invalid report",
    detail,
  }),
  idempotencyKeyReused: {
    status: 422,
    title: "Idempotency key reused",
    detail:
      `This idempotency key was sent with another report in the last ${IDEMPOTENCY_KEYS_KEPT_FOR.hours} hours. Create a new key for each draft.`,
  },
  unknownNode: {
    status: 404,
    title: "Unknown node",
    detail: "No node has this id in your scope.",
  },
  unknownTicket: {
    status: 404,
    title: "Unknown ticket",
    detail: "No ticket has this id in your scope.",
  },
  commandNotAllowed: (
    state: TicketState,
    command: TicketCommand,
  ): Problem => ({
    status: 409,
    title: "Not allowed from the ticket's state",
    detail: `The ticket is ${STATE_NAMES[state]}: ${
      COMMAND_NAMES[command]
    } is not allowed from that state.`,
  }),
  ticketChanged: (ticket: Ticket): Problem & Readonly<{ ticket: Ticket }> => ({
    status: 412,
    title: "Ticket changed since you read it",
    detail:
      "Someone changed the ticket since the version of `If-Match`: nothing was done. `ticket` is its current version, and the `ETag` its tag.",
    ticket,
  }),
  versionRequired: {
    status: 428,
    title: "Version required",
    detail:
      "Send the `ETag` of the version you read in `If-Match`, so that a change made since is never overwritten.",
  },
  tooManyWrites: (
    limitedBy: LimitedBy,
    { writes, per }: WriteLimit,
  ): Problem => ({
    status: 429,
    title: "Too many writes",
    detail: `${WRITE_LIMIT_HOLDERS[limitedBy]} wrote ${writes} times in ${
      per.total("seconds")
    } seconds, the limit of the public demonstration: nothing was done. Send it again after the seconds of \`Retry-After\`. Reads are not limited.`,
  }),
  invalidEffectivenessVerification: {
    status: 400,
    title: "Invalid effectiveness verification",
    detail:
      'Send its outcome: `{ "outcome": "verified" }` or `{ "outcome": "refuted" }`.',
  },
} as const satisfies Record<
  string,
  Problem | ((...details: never) => Problem)
>;
