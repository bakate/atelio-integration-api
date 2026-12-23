import type { Context, MiddlewareHandler } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { readCredential } from "./authentication.ts";
import { answerProblem, v2Problems } from "./problem.ts";
import type { Clock } from "./time.ts";

export type LimitedBy = "demo session" | "address" | "demonstration";

export type WriteLimit = Readonly<{ writes: number; per: Temporal.Duration }>;

// ADR 0021. The demonstration's own limit holds when a client lies about its address.
export const WRITE_LIMITS = {
  "demo session": { writes: 20, per: Temporal.Duration.from({ minutes: 1 }) },
  "address": { writes: 60, per: Temporal.Duration.from({ minutes: 1 }) },
  "demonstration": {
    writes: 300,
    per: Temporal.Duration.from({ minutes: 1 }),
  },
} as const satisfies Record<LimitedBy, WriteLimit>;

// Render's proxy puts the address of the client first (ADR 0021).
export const CLIENT_ADDRESS_HEADER = "X-Forwarded-For";

export const RETRY_AFTER_HEADER = "Retry-After";

const FirstForwardedAddress = z.string()
  .transform((forwarded) => forwarded.split(",")[0].trim())
  .pipe(z.string().min(1));

const DenoConnection = z.object({
  remoteAddr: z.object({ hostname: z.string() }),
});

const readClientAddress = (context: Context): string =>
  FirstForwardedAddress.safeParse(context.req.header(CLIENT_ADDRESS_HEADER))
    .data ??
    DenoConnection.safeParse(context.env).data?.remoteAddr.hostname ??
    "unknown";

type Counter = Readonly<{ limitedBy: LimitedBy; key: string }>;

const counter = (limitedBy: LimitedBy, of: string): Counter => ({
  limitedBy,
  key: `${limitedBy} ${of}`,
});

const countersOf = (context: Context): ReadonlyArray<Counter> => {
  const credential = readCredential(context.req.header("Authorization"));
  const shared = [
    counter("address", readClientAddress(context)),
    counter("demonstration", "public"),
  ];
  // A token that is not signed counts too: the other limits bound how many a client can make up.
  return credential?.scheme === "member"
    ? [counter("demo session", credential.value), ...shared]
    : shared;
};

type Window = Readonly<{ endsAt: Temporal.Instant; writes: number }>;

type Decision =
  | Readonly<{ outcome: "accepted"; windows: ReadonlyArray<[string, Window]> }>
  | Readonly<
    {
      outcome: "refused";
      limitedBy: LimitedBy;
      limit: WriteLimit;
      retryAfterSeconds: number;
    }
  >;

const isOpen = (window: Window | undefined, now: Temporal.Instant) =>
  window !== undefined && Temporal.Instant.compare(now, window.endsAt) < 0;

// Every counter is checked before any is counted, so a write one limit refuses costs nothing on the others.
const decideWrite = (
  { windows, counters, now }: Readonly<{
    windows: ReadonlyMap<string, Window>;
    counters: ReadonlyArray<Counter>;
    now: Temporal.Instant;
  }>,
): Decision => {
  const current = counters.map(({ limitedBy, key }) => {
    const window = windows.get(key);
    return {
      limitedBy,
      key,
      window: isOpen(window, now) ? window : undefined,
    };
  });
  const full = current.find(({ limitedBy, window }) =>
    window !== undefined && window.writes >= WRITE_LIMITS[limitedBy].writes
  );
  if (full?.window) {
    return {
      outcome: "refused",
      limitedBy: full.limitedBy,
      limit: WRITE_LIMITS[full.limitedBy],
      retryAfterSeconds: Math.ceil(
        now.until(full.window.endsAt).total("seconds"),
      ),
    };
  }
  return {
    outcome: "accepted",
    windows: current.map(({ limitedBy, key, window }) => [
      key,
      window
        ? { endsAt: window.endsAt, writes: window.writes + 1 }
        : { endsAt: now.add(WRITE_LIMITS[limitedBy].per), writes: 1 },
    ]),
  };
};

const SWEEP_EVERY = Temporal.Duration.from({ minutes: 1 });

/** Counts the writes of one entry point, in its memory: a restart forgets them (ADR 0021). */
export const limitWrites = (clock: Clock): MiddlewareHandler => {
  const windows = new Map<string, Window>();
  let nextSweepAt = clock().add(SWEEP_EVERY);

  const forgetEndedWindows = (now: Temporal.Instant): void => {
    if (Temporal.Instant.compare(now, nextSweepAt) < 0) return;
    for (const [key, window] of windows) {
      if (!isOpen(window, now)) windows.delete(key);
    }
    nextSweepAt = now.add(SWEEP_EVERY);
  };

  return createMiddleware(async (context, next) => {
    const now = clock();
    forgetEndedWindows(now);
    const decision = decideWrite({
      windows,
      counters: countersOf(context),
      now,
    });
    if (decision.outcome === "refused") {
      context.header(RETRY_AFTER_HEADER, String(decision.retryAfterSeconds));
      return answerProblem(
        context,
        v2Problems.tooManyWrites(decision.limitedBy, decision.limit),
      );
    }
    for (const [key, window] of decision.windows) windows.set(key, window);
    await next();
  });
};
