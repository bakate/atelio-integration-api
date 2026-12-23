import { integerBetween, pick, type Random } from "./random.ts";
import type { Node } from "./site-hierarchy.ts";

export type Category = "safety" | "quality" | "cost" | "delivery" | "people";

export type State = "reported" | "taken_on" | "resolved" | "closed";

/** A ticket or, once `deletedAt` is set, its tombstone. Times are ISO 8601, in UTC. */
export type Ticket = Readonly<{
  id: number;
  nodeId: number;
  category: Category;
  title: string;
  state: State;
  reportedAt: string;
  updatedAt: string;
  deletedAt: string | null;
  ownerId: number | null;
}>;

export type UnownedTicket = Omit<Ticket, "ownerId">;

type Change = Readonly<{ state: State; at: number }>;

const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;

/** Fixed, so that the same seed gives the same rows whatever the day it runs: the start of its today. */
export const HISTORY_END =
  Temporal.Instant.from("2026-12-20T00:00:00Z").epochMilliseconds;
export const HISTORY_DAYS = 90;
const HISTORY_START = HISTORY_END - HISTORY_DAYS * DAY;

const MAXIMUM_TICKETS_PER_SITE_AND_DAY = 3;
const LINE_SHARE = 0.8;
const DELETED_SHARE = 0.04;
const REFUTED_SHARE = 0.15;

export const DEVIATIONS: ReadonlyArray<
  Readonly<{ category: Category; title: string }>
> = [
  { category: "safety", title: "Guard rail missing" },
  { category: "safety", title: "Emergency exit obstructed" },
  { category: "safety", title: "Slippery floor" },
  { category: "quality", title: "Label printed off-centre" },
  { category: "quality", title: "Seal not airtight" },
  { category: "quality", title: "Weight below the standard" },
  { category: "cost", title: "Compressed air leak" },
  { category: "cost", title: "Too much packaging film used" },
  { category: "delivery", title: "Changeover longer than planned" },
  { category: "delivery", title: "Pallets waiting for a truck" },
  { category: "people", title: "Workstation instructions out of date" },
  { category: "people", title: "Training record missing" },
];

/** Always three decimals, so that every time of the history has the same format. */
export const isoTime = (epochMilliseconds: number): string =>
  Temporal.Instant.fromEpochMilliseconds(epochMilliseconds)
    .toString({ smallestUnit: "millisecond" });

const nextChange = (random: Random, { state, at }: Change): Change | null => {
  switch (state) {
    case "reported":
      return {
        state: "taken_on",
        at: at + integerBetween(random, { minimum: HOUR, maximum: 4 * DAY }),
      };
    case "taken_on":
      return {
        state: "resolved",
        at: at + integerBetween(random, { minimum: DAY, maximum: 20 * DAY }),
      };
    case "resolved": {
      const refuted = random() < REFUTED_SHARE;
      const verifiedAt = at +
        integerBetween(random, { minimum: 3 * DAY, maximum: 20 * DAY });
      return { state: refuted ? "taken_on" : "closed", at: verifiedAt };
    }
    case "closed":
      return null;
  }
};

const latestChangeBefore = (
  random: Random,
  { reportedAt, end }: Readonly<{ reportedAt: number; end: number }>,
): Change => {
  let latest: Change = { state: "reported", at: reportedAt };
  let next = nextChange(random, latest);
  while (next !== null && next.at < end) {
    latest = next;
    next = nextChange(random, latest);
  }
  return latest;
};

const generateTicket = (
  random: Random,
  { siteNodes, dayStart }: Readonly<
    { siteNodes: ReadonlyArray<Node>; dayStart: number }
  >,
): Omit<UnownedTicket, "id"> => {
  const lines = siteNodes.filter((node) => node.level === "line");
  const node = pick(random, random() < LINE_SHARE ? lines : siteNodes);
  const reportedAt = dayStart +
    integerBetween(random, { minimum: 0, maximum: DAY - 1 });
  const deletedAt = random() < DELETED_SHARE
    ? integerBetween(random, { minimum: reportedAt + 1, maximum: HISTORY_END })
    : null;
  const latest = latestChangeBefore(random, {
    reportedAt,
    end: deletedAt ?? HISTORY_END,
  });

  return {
    nodeId: node.id,
    ...pick(random, DEVIATIONS),
    state: latest.state,
    reportedAt: isoTime(reportedAt),
    updatedAt: isoTime(deletedAt ?? latest.at),
    deletedAt: deletedAt === null ? null : isoTime(deletedAt),
  };
};

export const generateTickets = (
  random: Random,
  nodes: ReadonlyArray<Node>,
): ReadonlyArray<UnownedTicket> => {
  const branches = nodes
    .filter((node) => node.level === "site")
    .map((site) => nodes.filter((node) => node.path.startsWith(site.path)));
  const dayStarts = Array.from(
    { length: HISTORY_DAYS },
    (_, day) => HISTORY_START + day * DAY,
  );

  return dayStarts
    .flatMap((dayStart) =>
      branches.flatMap((siteNodes) =>
        Array.from(
          {
            length: integerBetween(random, {
              minimum: 0,
              maximum: MAXIMUM_TICKETS_PER_SITE_AND_DAY,
            }),
          },
          () => generateTicket(random, { siteNodes, dayStart }),
        )
      )
    )
    .toSorted((one, other) =>
      Temporal.Instant.compare(one.reportedAt, other.reportedAt)
    )
    .map((ticket, index) => ({ id: index + 1, ...ticket }));
};
