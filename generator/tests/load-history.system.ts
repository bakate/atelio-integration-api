import { node, ticket } from "@atelio/api/schema";
import { openTestDatabase } from "@atelio/api/testing";
import type { History } from "../src/generate-history.ts";
import { loadHistory } from "../src/load-history.ts";

/** Writes a time read from PostgreSQL the way the history does. */
const isoTime = (time: string): string =>
  Temporal.Instant.from(time).toString({ smallestUnit: "millisecond" });

export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
  const { database } = testDatabase;

  return {
    loadHistory: (history: History) => loadHistory(database, history),
    closeThenDeleteEveryTicket: async (): Promise<void> => {
      await database.update(ticket).set({ state: "closed" });
      await database.delete(ticket);
    },
    readStoredHistory: async (): Promise<History> => {
      const tickets = await database.select().from(ticket).orderBy(ticket.id);
      return {
        nodes: await database.select().from(node).orderBy(node.id),
        tickets: tickets.map((row) => ({
          ...row,
          reportedAt: isoTime(row.reportedAt),
          updatedAt: isoTime(row.updatedAt),
          deletedAt: row.deletedAt && isoTime(row.deletedAt),
        })),
      };
    },
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
