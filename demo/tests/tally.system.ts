import { type Collected, type Tally, tallyAgainstTruth } from "../src/tally.ts";

/** A sync's changes and the database's truth, told one ticket at a time. */
export const createSystemUnderTest = () => {
  const collected: Array<Collected> = [];
  const ticketIds = new Set<number>();
  const tombstoneIds = new Set<number>();

  return {
    syncReturnsTicket: (id: number, updatedAt: string) =>
      collected.push({ id, version: updatedAt, deleted: false }),
    syncReturnsTombstone: (id: number, deletedAt: string) =>
      collected.push({ id, version: deletedAt, deleted: true }),
    ticketExists: (id: number) => ticketIds.add(id),
    ticketWasDeleted: (id: number) => tombstoneIds.add(id),
    tally: (): Tally =>
      tallyAgainstTruth(collected, { ticketIds, tombstoneIds }),
  };
};
