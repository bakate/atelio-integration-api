import { z } from "zod";
import { callV2 } from "../entry-point/v2.ts";
import { CATEGORIES } from "../shop-floor/categories.ts";

export const TICKET_STATES = [
  "reported",
  "taken_on",
  "resolved",
  "closed",
] as const;

export type TicketState = (typeof TICKET_STATES)[number];

const DeletedTicket = z.object({
  id: z.number(),
  category: z.enum(CATEGORIES),
  title: z.string(),
});

/** A ticket the huddle can act on, in the version it shows. */
export const HuddleTicket = DeletedTicket.extend({
  state: z.enum(TICKET_STATES),
  updated_at: z.string(),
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

export type GroupWithStates = Exclude<HuddleGroup, "deleted">;

const EndedHuddle = z.object({
  ended_at: z.string(),
  ran_by: z.object({ name: z.string() }),
});

export type EndedHuddle = Readonly<z.infer<typeof EndedHuddle>>;

const CurrentHuddle = z.object({
  new: z.array(HuddleTicket),
  stalled: z.array(HuddleTicket),
  verification_due: z.array(HuddleTicket),
  deleted: z.array(DeletedTicket),
  other_count: z.number(),
  last_huddle: EndedHuddle.nullable(),
  cursor: z.string(),
});

export type CurrentHuddle = Readonly<z.infer<typeof CurrentHuddle>>;

export const ticketsWithAState = ({
  new: added,
  stalled,
  verification_due,
}: CurrentHuddle): number =>
  added.length + stalled.length + verification_due.length;

/** The huddle with this ticket in its new version, in the group it was shown in. */
export const showNewVersion = (
  huddle: CurrentHuddle,
  ticket: HuddleTicket,
): CurrentHuddle => {
  const replaced = (shown: ReadonlyArray<HuddleTicket>) =>
    shown.map((each) => (each.id === ticket.id ? ticket : each));
  return {
    ...huddle,
    new: replaced(huddle.new),
    stalled: replaced(huddle.stalled),
    verification_due: replaced(huddle.verification_due),
  };
};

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

export type HuddleEnding = Readonly<{ outcome: "ended" | "failed" }>;

/** Ending it again with nothing new since is ended too: the entry point records nothing more. */
export const endHuddle = async (cursor: string): Promise<HuddleEnding> => {
  const answer = await callV2({
    path: "/v2/huddles/current/end",
    schema: EndedHuddle,
    post: { cursor },
  });
  return { outcome: answer.outcome === "answered" ? "ended" : "failed" };
};
