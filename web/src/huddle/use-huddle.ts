import { onMounted, ref, shallowRef } from "vue";
import {
  endHuddle,
  type HuddleEnding,
  type HuddleReading,
  type HuddleTicket,
  readCurrentHuddle,
  showNewVersion,
} from "./current-huddle.ts";
import {
  actionsOffered,
  actOnTicket,
  type ActionResult,
  type TicketAction,
} from "./ticket-actions.ts";

/** What the screen tells of the last action on a ticket. */
export type ActionNotice = Readonly<
  | {
      outcome: "applied" | "changed by a colleague";
      state: HuddleTicket["state"];
    }
  | { outcome: "not allowed" | "deleted" | "failed" }
>;

/** What the screen shows of one ticket it can act on. */
export type TicketView = Readonly<{
  actions: ReadonlyArray<TicketAction>;
  busy: boolean;
  notice: ActionNotice | undefined;
}>;

const noticeOf = (result: ActionResult): ActionNotice =>
  "ticket" in result
    ? { outcome: result.outcome, state: result.ticket.state }
    : result;

export const useHuddle = () => {
  const reading = ref<HuddleReading>();
  const ending = ref<HuddleEnding["outcome"] | "ending">();
  const notices = shallowRef<ReadonlyMap<number, ActionNotice>>(new Map());
  const acting = shallowRef<ReadonlySet<number>>(new Set());

  const read = async () => {
    reading.value = undefined;
    notices.value = new Map();
    reading.value = await readCurrentHuddle();
  };

  const end = async (cursor: string) => {
    if (ending.value === "ending") return;
    ending.value = "ending";
    const { outcome } = await endHuddle(cursor);
    ending.value = outcome;
    if (outcome === "ended") {
      notices.value = new Map();
      reading.value = await readCurrentHuddle();
    }
  };

  const act = async (
    ticket: HuddleTicket,
    action: TicketAction,
  ): Promise<ActionNotice | undefined> => {
    if (acting.value.has(ticket.id)) return undefined;
    acting.value = new Set(acting.value).add(ticket.id);
    const result = await actOnTicket(ticket, action);
    acting.value = new Set([...acting.value].filter((id) => id !== ticket.id));
    const notice = noticeOf(result);
    notices.value = new Map(notices.value).set(ticket.id, notice);
    if ("ticket" in result && reading.value?.outcome === "read") {
      reading.value = {
        outcome: "read",
        huddle: showNewVersion(reading.value.huddle, result.ticket),
      };
    }
    return notice;
  };

  const ticketView = (ticket: HuddleTicket): TicketView => {
    const notice = notices.value.get(ticket.id);
    return {
      actions: actionsOffered(ticket, notice?.outcome),
      busy: acting.value.has(ticket.id),
      notice,
    };
  };

  onMounted(read);

  return { reading, read, ending, end, ticketView, act };
};
