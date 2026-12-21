import { z } from "zod";

// The years ISO 8601 writes with four digits, which PostgreSQL reads too.
const EARLIEST = Temporal.Instant.from("0001-01-01T00:00:00Z");
const LATEST = Temporal.Instant.from("9999-12-31T23:59:59Z");

const parseInstant = (text: string): Temporal.Instant | undefined => {
  try {
    const instant = Temporal.Instant.from(text);
    const isStorable = Temporal.Instant.compare(instant, EARLIEST) >= 0 &&
      Temporal.Instant.compare(instant, LATEST) <= 0;
    return isStorable ? instant : undefined;
  } catch {
    return undefined;
  }
};

/** Writes a time read from PostgreSQL in ISO 8601, in UTC. */
export const isoTime = (time: string): string =>
  Temporal.Instant.from(time).toString();

/** An ISO 8601 time with its offset, brought to UTC and to the microseconds PostgreSQL keeps. */
export const InstantText = z.string().transform((text, context) => {
  const instant = parseInstant(text);
  if (!instant) {
    context.addIssue({ code: "custom", message: "Not a time with an offset" });
    return z.NEVER;
  }
  // Down, never to the nearest: PostgreSQL would round up, past a ticket changed just after.
  return instant
    .round({ smallestUnit: "microsecond", roundingMode: "floor" })
    .toString();
});
