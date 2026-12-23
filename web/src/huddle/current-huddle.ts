import { z } from "zod";
import { callV2 } from "../entry-point/v2.ts";

export const CATEGORIES = [
  "safety",
  "quality",
  "cost",
  "delivery",
  "people",
] as const;

export type Category = (typeof CATEGORIES)[number];

const HuddleTicket = z.object({
  id: z.number(),
  category: z.enum(CATEGORIES),
  title: z.string(),
});

export type HuddleTicket = Readonly<z.infer<typeof HuddleTicket>>;

/** The groups a huddle reviews, in the order the screen shows them. */
export const HUDDLE_GROUPS = [
  "new",
  "stalled",
  "verification_due",
  "deleted",
] as const;

export type HuddleGroup = (typeof HUDDLE_GROUPS)[number];

const CurrentHuddle = z.object({
  new: z.array(HuddleTicket),
  stalled: z.array(HuddleTicket),
  verification_due: z.array(HuddleTicket),
  deleted: z.array(HuddleTicket),
  other_count: z.number(),
});

export type CurrentHuddle = Readonly<z.infer<typeof CurrentHuddle>>;

export type HuddleReading = Readonly<
  { outcome: "read"; huddle: CurrentHuddle } | { outcome: "failed" }
>;

export const readCurrentHuddle = async (): Promise<HuddleReading> => {
  const answer = await callV2({
    path: "/v2/huddles/current",
    schema: CurrentHuddle,
  });
  return answer.outcome === "answered"
    ? { outcome: "read", huddle: answer.body }
    : { outcome: "failed" };
};
