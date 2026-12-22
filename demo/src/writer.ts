import type { Database } from "@atelio/api/database";
import { ticket } from "@atelio/api/schema";
import type { History, State, Ticket } from "@atelio/generator";
import { createRandom } from "@atelio/generator/random";
import { eq, inArray } from "drizzle-orm";

type Change = Readonly<{ id: number; state: State }>;

/** What the concurrent writer does between two pages of a sync. */
export type Round = Readonly<{
  changes: ReadonlyArray<Change>;
  deletions: ReadonlyArray<number>;
}>;

const ROUNDS = 10;
const CHANGES_PER_ROUND = 3;
const DELETIONS_PER_ROUND = 1;
// A ticket reported by mistake is deleted soon after: deletions are among the latest changes.
const RECENT_TICKETS = 100;

const NEXT_STATE = {
  reported: "taken_on",
  taken_on: "resolved",
  resolved: "closed",
} as const satisfies Record<Exclude<State, "closed">, State>;

const canMoveOn = (
  item: Ticket,
): item is Ticket & { state: keyof typeof NEXT_STATE } =>
  item.state !== "closed";

const shuffle = <Item>(
  seed: number,
  items: ReadonlyArray<Item>,
): ReadonlyArray<Item> => {
  const random = createRandom(seed);
  return items
    .map((item) => ({ item, rank: random() }))
    .toSorted((one, other) => one.rank - other.rank)
    .map(({ item }) => item);
};

const latestFirst = (one: Ticket, other: Ticket): number =>
  Temporal.Instant.compare(other.updatedAt, one.updatedAt);

const inRounds = <Item>(
  items: ReadonlyArray<Item>,
  perRound: number,
): ReadonlyArray<ReadonlyArray<Item>> =>
  Array.from(
    { length: ROUNDS },
    (_, round) => items.slice(round * perRound, (round + 1) * perRound),
  );

/**
 * The writes of the demo, a pure function of the history and its seed: each round moves some
 * tickets of the division to their next state and deletes a recent one, never the same ticket twice.
 */
export const planWrites = (
  { history, divisionNodeIds, seed }: Readonly<
    { history: History; divisionNodeIds: ReadonlySet<number>; seed: number }
  >,
): ReadonlyArray<Round> => {
  const liveTickets = shuffle(
    seed,
    history.tickets.filter(({ nodeId, deletedAt }) =>
      divisionNodeIds.has(nodeId) && deletedAt === null
    ),
  );

  const changes = liveTickets.filter(canMoveOn)
    .slice(0, ROUNDS * CHANGES_PER_ROUND)
    .map(({ id, state }): Change => ({ id, state: NEXT_STATE[state] }));
  const changedIds = new Set(changes.map(({ id }) => id));
  const recentTickets = liveTickets
    .filter(({ id }) => !changedIds.has(id))
    .toSorted(latestFirst)
    .slice(0, RECENT_TICKETS);
  const deletions = shuffle(seed, recentTickets)
    .slice(0, ROUNDS * DELETIONS_PER_ROUND)
    .map(({ id }) => id);

  const changesByRound = inRounds(changes, CHANGES_PER_ROUND);
  const deletionsByRound = inRounds(deletions, DELETIONS_PER_ROUND);
  return changesByRound.map((roundChanges, round) => ({
    changes: roundChanges,
    deletions: deletionsByRound[round],
  }));
};

/** Writes one round, each change committed on its own, as the shop floor would. */
const writeRound = async (
  database: Database,
  { changes, deletions }: Round,
): Promise<void> => {
  for (const { id, state } of changes) {
    await database.update(ticket).set({ state }).where(eq(ticket.id, id));
  }
  // The triggers of the legacy migrations turn a deletion into a tombstone (ADR 0007).
  await database.delete(ticket).where(inArray(ticket.id, [...deletions]));
};

export type Writer = Readonly<{
  betweenPages: (pagesRead: number) => Promise<void>;
  checkEveryRoundWritten: () => void;
}>;

/**
 * The writer of one sync: it writes the round planned after each page, and refuses a sync that
 * ended before its last round, whose writes would then differ from those of the other sync.
 */
export const startWriter = (
  database: Database,
  rounds: ReadonlyArray<Round>,
): Writer => {
  let roundsWritten = 0;
  return {
    betweenPages: async (pagesRead: number): Promise<void> => {
      const round = rounds.at(pagesRead - 1);
      if (!round) return;
      await writeRound(database, round);
      roundsWritten++;
    },
    checkEveryRoundWritten: (): void => {
      if (roundsWritten < rounds.length) {
        throw new Error(
          `The sync ended after ${roundsWritten} of the writer's ${rounds.length} rounds: lower the page size`,
        );
      }
    },
  };
};
