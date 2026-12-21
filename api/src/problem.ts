import type { Context } from "hono";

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
