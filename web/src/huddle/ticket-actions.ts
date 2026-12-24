import { z } from "zod";
import { callV2 } from "../entry-point/v2.ts";
import { HuddleTicket, type TicketState } from "./current-huddle.ts";

/** The actions the huddle offers, in the order its recap counts them. */
export const TICKET_ACTIONS = [
  "take on",
  "resolve",
  "verified",
  "refuted",
] as const;

export type TicketAction = (typeof TICKET_ACTIONS)[number];

/** What each state allows, as v2's transition table does (ADR 0012). */
const ACTIONS_ALLOWED = {
  reported: ["take on"],
  taken_on: ["resolve"],
  resolved: ["verified", "refuted"],
  closed: [],
} as const satisfies Record<TicketState, ReadonlyArray<TicketAction>>;

/** The actions a ticket offers after its last action, if any: a deleted ticket offers none. */
export const actionsOffered = (
  { state }: HuddleTicket,
  lastOutcome?: ActionResult["outcome"],
): ReadonlyArray<TicketAction> =>
  lastOutcome === "deleted" ? [] : ACTIONS_ALLOWED[state];

const ACTION_REQUESTS = {
  "take on": { command: "take-on", post: {} },
  resolve: { command: "resolve", post: {} },
  verified: {
    command: "effectiveness-verification",
    post: { outcome: "verified" },
  },
  refuted: {
    command: "effectiveness-verification",
    post: { outcome: "refuted" },
  },
} as const satisfies Record<
  TicketAction,
  Readonly<{ command: string; post: unknown }>
>;

const TicketChanged = z.object({ ticket: HuddleTicket });

export type ActionResult = Readonly<
  | { outcome: "applied" | "changed by a colleague"; ticket: HuddleTicket }
  | { outcome: "not allowed" | "deleted" | "failed" }
>;

const REFUSALS: Readonly<Partial<Record<number, "not allowed" | "deleted">>> = {
  409: "not allowed",
  410: "deleted",
};

// v2's ETag is the ticket's quoted update time (ADR 0018): the screen acts on the version it shows,
// never on one read again, which could be a colleague's.
const versionTag = ({ updated_at }: HuddleTicket) => `"${updated_at}"`;

export const actOnTicket = async (
  ticket: HuddleTicket,
  action: TicketAction,
): Promise<ActionResult> => {
  const { command, post } = ACTION_REQUESTS[action];
  const answer = await callV2({
    path: `/v2/tickets/${ticket.id}/${command}`,
    schema: HuddleTicket,
    post,
    ifMatch: versionTag(ticket),
  });
  if (answer.outcome === "answered") {
    return { outcome: "applied", ticket: answer.body };
  }
  if (answer.outcome === "failed") return { outcome: "failed" };
  if (answer.status === 412) {
    const changed = TicketChanged.safeParse(answer.body);
    return changed.success
      ? { outcome: "changed by a colleague", ticket: changed.data.ticket }
      : { outcome: "failed" };
  }
  return { outcome: REFUSALS[answer.status] ?? "failed" };
};
