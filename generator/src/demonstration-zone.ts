import { STALLED_AFTER, VERIFICATION_DUE_AFTER } from "@atelio/api/huddles";
import { integerBetween, pick, type Random } from "./random.ts";
import type { Node } from "./site-hierarchy.ts";
import {
  DAY,
  DEVIATIONS,
  HISTORY_DAYS,
  HISTORY_END,
  isoTime,
  type State,
  type UnownedTicket,
} from "./tickets.ts";

/** When every zone's last huddle ended: the day before the history's today, at 08:30. */
export const LAST_HUDDLE_END = Temporal.Instant
  .fromEpochMilliseconds(HISTORY_END)
  .subtract({ hours: 24 })
  .add({ hours: 8, minutes: 30 })
  .epochMilliseconds;

type Window = Readonly<{ from: number; to: number }>;

type Draft = Readonly<{
  state: State;
  reported: Window;
  changed?: Window;
  deleted?: Window;
}>;

const SINCE_THE_HUDDLE: Window = {
  from: LAST_HUDDLE_END + 1,
  to: HISTORY_END - 1,
};

const beforeTheEnd = (
  { atLeast, atMost }: Readonly<{ atLeast: number; atMost: number }>,
): Window => ({ from: HISTORY_END - atMost, to: HISTORY_END - atLeast });

const STALLED = STALLED_AFTER.total("milliseconds");
const VERIFICATION_DUE = VERIFICATION_DUE_AFTER.total("milliseconds");

// With the tickets the zone already holds, about 14 to review among about 300 (#34).
const CALIBRATION: ReadonlyArray<Readonly<{ count: number; draft: Draft }>> = [
  { count: 4, draft: { state: "reported", reported: SINCE_THE_HUDDLE } },
  {
    count: 4,
    draft: {
      state: "taken_on",
      reported: beforeTheEnd({ atLeast: 15 * DAY, atMost: 30 * DAY }),
      changed: beforeTheEnd({
        atLeast: STALLED + DAY,
        atMost: STALLED + 10 * DAY,
      }),
    },
  },
  {
    count: 3,
    draft: {
      state: "resolved",
      reported: beforeTheEnd({ atLeast: 30 * DAY, atMost: 45 * DAY }),
      changed: beforeTheEnd({
        atLeast: VERIFICATION_DUE + DAY,
        atMost: VERIFICATION_DUE + 15 * DAY,
      }),
    },
  },
  {
    count: 2,
    draft: {
      state: "reported",
      reported: beforeTheEnd({ atLeast: 2 * DAY, atMost: 10 * DAY }),
      deleted: SINCE_THE_HUDDLE,
    },
  },
  {
    count: 265,
    draft: {
      state: "closed",
      reported: beforeTheEnd({ atLeast: 40 * DAY, atMost: HISTORY_DAYS * DAY }),
      changed: beforeTheEnd({ atLeast: 2 * DAY, atMost: 39 * DAY }),
    },
  },
];

const timeIn = (random: Random, { from, to }: Window): number =>
  integerBetween(random, { minimum: from, maximum: to });

export const findDemonstrationZone = (nodes: ReadonlyArray<Node>): Node => {
  const zone = nodes.find(({ level }) => level === "zone");
  if (!zone) throw new Error("The site hierarchy has no zone");
  return zone;
};

/**
 * The tickets added to the demonstration zone, so that its huddle has a calibrated number to review:
 * none is part of milestone 1's history, on which demo-sync's counts rest.
 */
export const calibrateDemonstrationZone = (
  random: Random,
  { nodes, firstId }: Readonly<{ nodes: ReadonlyArray<Node>; firstId: number }>,
): ReadonlyArray<UnownedTicket> => {
  const zone = findDemonstrationZone(nodes);
  const lines = nodes.filter(({ parentId }) => parentId === zone.id);
  const drafts = CALIBRATION.flatMap(({ count, draft }) =>
    Array.from({ length: count }, () => draft)
  );
  return drafts.map((draft, index) => {
    const reportedAt = timeIn(random, draft.reported);
    const changedAt = draft.changed
      ? timeIn(random, draft.changed)
      : reportedAt;
    const deletedAt = draft.deleted ? timeIn(random, draft.deleted) : null;
    return {
      id: firstId + index,
      nodeId: pick(random, lines).id,
      ...pick(random, DEVIATIONS),
      state: draft.state,
      reportedAt: isoTime(reportedAt),
      updatedAt: isoTime(deletedAt ?? changedAt),
      deletedAt: deletedAt === null ? null : isoTime(deletedAt),
    };
  });
};
