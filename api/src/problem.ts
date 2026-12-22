import type { Context } from "hono";
import type { Permission } from "./api-keys.ts";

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

export const v2Problems = {
  invalidSyncRequest: (detail: string): Problem => ({
    status: 400,
    title: "Invalid sync request",
    detail,
  }),
  invalidApiKey: {
    status: 401,
    title: "Invalid API key",
    detail:
      "The API key is missing, unknown or revoked. Send yours in the header `Authorization: Bearer <API key>`.",
  },
  missingPermission: (permission: Permission): Problem => ({
    status: 403,
    title: "Missing permission",
    detail: `The API key is valid, but lacks the permission \`${permission}\`.`,
  }),
  unknownTicket: {
    status: 404,
    title: "Unknown ticket",
    detail: "No ticket has this id in the scope of the API key.",
  },
} as const satisfies Record<
  string,
  Problem | ((detail: never) => Problem)
>;
