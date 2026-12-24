import { computed, onMounted, ref, shallowRef } from "vue";
import {
  type CurrentHuddle,
  endHuddle,
  HUDDLE_GROUPS,
  type HuddleGroup,
  type HuddleTicket,
  readCurrentHuddle,
  showNewVersion,
  ticketsWithAState,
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
  treated: boolean;
}>;

/** An action v2 applied during this reading of the huddle; the screen alone keeps it. */
type AppliedAction = Readonly<{ ticketId: number; action: TicketAction }>;

export type HuddleProgress = Readonly<{ treated: number; shown: number }>;

export type RecapCounts = Readonly<Record<TicketAction, number>>;

const timesApplied = (
  applied: ReadonlyArray<AppliedAction>,
  action: TicketAction,
) => applied.filter((each) => each.action === action).length;

const recapOf = (applied: ReadonlyArray<AppliedAction>): RecapCounts => ({
  "take on": timesApplied(applied, "take on"),
  resolve: timesApplied(applied, "resolve"),
  verified: timesApplied(applied, "verified"),
  refuted: timesApplied(applied, "refuted"),
});

export type HuddleFilter = "all" | HuddleGroup;

type OpenHuddle = Readonly<{
  phase: "open";
  huddle: CurrentHuddle;
  ending: "ending" | "failed" | undefined;
}>;

type Stage = Readonly<
  | { phase: "reading" }
  | { phase: "failed" }
  | OpenHuddle
  | { phase: "ended"; recap: RecapCounts }
>;

/** Where the huddle stands; only an open huddle can be acted on, filtered or ended. */
export type HuddlePhase = Readonly<
  | Exclude<Stage, OpenHuddle>
  | (OpenHuddle & {
      progress: HuddleProgress;
      filter: HuddleFilter;
      groupsShown: ReadonlyArray<HuddleGroup>;
    })
>;

const groupsFiltered = (filter: HuddleFilter): ReadonlyArray<HuddleGroup> =>
  filter === "all" ? HUDDLE_GROUPS : [filter];

const noticeOf = (result: ActionResult): ActionNotice =>
  "ticket" in result
    ? { outcome: result.outcome, state: result.ticket.state }
    : result;

export const useHuddle = () => {
  const stage = shallowRef<Stage>({ phase: "reading" });
  const filter = ref<HuddleFilter>("all");
  const notices = shallowRef<ReadonlyMap<number, ActionNotice>>(new Map());
  const acting = shallowRef<ReadonlySet<number>>(new Set());
  const applied = shallowRef<ReadonlyArray<AppliedAction>>([]);
  const treated = computed(
    () => new Set(applied.value.map(({ ticketId }) => ticketId)),
  );

  const phase = computed((): HuddlePhase => {
    const current = stage.value;
    if (current.phase !== "open") return current;
    return {
      ...current,
      progress: {
        treated: treated.value.size,
        shown: ticketsWithAState(current.huddle),
      },
      filter: filter.value,
      groupsShown: groupsFiltered(filter.value),
    };
  });

  const changeTheOpenHuddleAsItIsNow = (
    change: (open: OpenHuddle) => Stage,
  ) => {
    const current = stage.value;
    if (current.phase === "open") stage.value = change(current);
  };

  const forgetTheReading = () => {
    notices.value = new Map();
    applied.value = [];
    filter.value = "all";
  };

  const read = async () => {
    stage.value = { phase: "reading" };
    forgetTheReading();
    const reading = await readCurrentHuddle();
    stage.value =
      reading.outcome === "read"
        ? { phase: "open", huddle: reading.huddle, ending: undefined }
        : { phase: "failed" };
  };

  const end = async () => {
    const current = stage.value;
    if (current.phase !== "open" || current.ending === "ending") return;
    stage.value = { ...current, ending: "ending" };
    const { outcome } = await endHuddle(current.huddle.cursor);
    changeTheOpenHuddleAsItIsNow((open) =>
      outcome === "ended"
        ? { phase: "ended", recap: recapOf(applied.value) }
        : { ...open, ending: "failed" },
    );
  };

  const choose = (chosen: HuddleFilter) => {
    filter.value = chosen;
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
    if (result.outcome === "applied") {
      applied.value = [...applied.value, { ticketId: ticket.id, action }];
    }
    if ("ticket" in result) {
      changeTheOpenHuddleAsItIsNow((open) => ({
        ...open,
        huddle: showNewVersion(open.huddle, result.ticket),
      }));
    }
    return notice;
  };

  const ticketView = (ticket: HuddleTicket): TicketView => {
    const notice = notices.value.get(ticket.id);
    return {
      actions: actionsOffered(ticket, notice?.outcome),
      busy: acting.value.has(ticket.id),
      notice,
      treated: treated.value.has(ticket.id),
    };
  };

  onMounted(read);

  return { phase, read, end, choose, ticketView, act };
};
