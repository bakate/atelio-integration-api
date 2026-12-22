import type { MiddlewareHandler } from "hono";
import { every } from "hono/combine";
import { createMiddleware } from "hono/factory";
import { proxy } from "hono/proxy";
import { z } from "zod";
import { answerProblem, type Problem } from "./problem.ts";

export type V1Service = Readonly<{ url: string; timeoutMilliseconds: number }>;

const LOCAL_V1_URL = "http://127.0.0.1:8001";

// Render's free plan takes about a minute to wake v1 up.
const TIMEOUT_MILLISECONDS = 90_000;

const V1Url = z.url({ protocol: /^https?$/ }).default(LOCAL_V1_URL);

export const v1Service = (): V1Service => ({
  url: V1Url.parse(Deno.env.get("V1_URL")),
  timeoutMilliseconds: TIMEOUT_MILLISECONDS,
});

// Render's free plan stops both services when idle: waking v1 as the entry point starts overlaps
// their two starts, instead of making the first v1 call wait for one after the other.
export const wakeV1 = async (
  { url, timeoutMilliseconds }: V1Service,
): Promise<void> => {
  try {
    const answer = await fetch(new URL("/", url), {
      signal: AbortSignal.timeout(timeoutMilliseconds),
    });
    await answer.body?.cancel();
  } catch (error) {
    console.error("v1 did not wake up", error);
  }
};

export const V1_DEPRECATION = {
  since: "2027-01-01T00:00:00Z",
  // RFC 8594: an HTTP date.
  servedUntil: "Sat, 01 Jan 2028 00:00:00 GMT",
  migrationGuide:
    "https://github.com/bakate/atelio-integration-api/blob/main/docs/migration-guide.md",
} as const;

export const v1Problems = {
  timedOut: {
    status: 504,
    title: "v1 took too long to answer",
    detail: "v1 may be starting. Send the same call again in a minute.",
  },
  unreachable: {
    status: 502,
    title: "v1 cannot be reached",
    detail:
      "v1 is down, or its answer was cut short. Send the same call again later.",
  },
} as const satisfies Record<string, Problem>;

// RFC 9745: a Unix time in seconds, after an @.
const toDeprecationDate = (time: string): string =>
  `@${Temporal.Instant.from(time).epochMilliseconds / 1000}`;

const announceDeprecation = createMiddleware(async (context, next) => {
  await next();
  const { since, servedUntil, migrationGuide } = V1_DEPRECATION;
  context.header("Deprecation", toDeprecationDate(since));
  context.header("Sunset", servedUntil);
  context.header(
    "Link",
    `<${migrationGuide}>; rel="deprecation"; type="text/html"`,
    { append: true },
  );
});

const hasTimedOut = (error: unknown): boolean =>
  error instanceof DOMException && error.name === "TimeoutError";

const forwardToV1 = ({ url, timeoutMilliseconds }: V1Service) =>
  createMiddleware(async (context) => {
    const call = context.req.raw;
    const { pathname, search } = new URL(call.url);
    // fetch sends a stream chunked, and WSGI servers such as Django's read no chunked body.
    const body = call.body ? await call.arrayBuffer() : undefined;

    try {
      const answer = await proxy(new URL(pathname + search, url), {
        raw: call,
        body,
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMilliseconds),
      });
      // Read in full: once a status is sent, a v1 that stops halfway cannot become an error.
      const content = await answer.arrayBuffer();
      // The Fetch standard refuses even an empty body with a 204 or a 304.
      return new Response(content.byteLength > 0 ? content : null, answer);
    } catch (error) {
      console.error("v1 did not answer", error);
      return answerProblem(
        context,
        hasTimedOut(error) ? v1Problems.timedOut : v1Problems.unreachable,
      );
    }
  });

export const serveV1 = (v1: V1Service): MiddlewareHandler =>
  every(announceDeprecation, forwardToV1(v1));
