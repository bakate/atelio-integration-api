import type { Context } from "hono";
import type { Credential } from "./authentication.ts";
import type { DemoSessionAuthentication } from "./demo-sessions.ts";
import type { Permission } from "./scope.ts";

export type Problem = Readonly<{
  status: 400 | 401 | 403 | 404 | 502 | 504;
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

const PERMISSION_HOLDERS = {
  "API key": "The API key is valid, but lacks",
  "demo session": "The member's role lacks",
} as const satisfies Record<Credential, string>;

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
  unknownTicket: {
    status: 404,
    title: "Unknown ticket",
    detail: "No ticket has this id in your scope.",
  },
} as const satisfies Record<
  string,
  Problem | ((...details: never) => Problem)
>;
