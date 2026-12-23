import { assertExists } from "@std/assert";
import { issueApiKey } from "@atelio/api/api-keys";
import { apiKey, huddle, member, node, ticket } from "@atelio/api/schema";
import type { Database } from "@atelio/api/database";
import { openTestDatabase } from "@atelio/api/testing";
import type { History } from "../src/generate-history.ts";
import { loadHistory } from "../src/load-history.ts";

const isoTime = (time: string): string =>
  Temporal.Instant.from(time).toString({ smallestUnit: "millisecond" });

export const readStoredHistory = async (
  database: Database,
): Promise<History> => {
  const tickets = await database.select().from(ticket).orderBy(ticket.id);
  const huddles = await database.select().from(huddle).orderBy(huddle.id);
  return {
    nodes: await database.select().from(node).orderBy(node.id),
    members: await database.select().from(member).orderBy(member.id),
    // A history has no description: its tickets keep the column's default.
    tickets: tickets.map(({ description: _description, ...row }) => ({
      ...row,
      reportedAt: isoTime(row.reportedAt),
      updatedAt: isoTime(row.updatedAt),
      deletedAt: row.deletedAt && isoTime(row.deletedAt),
    })),
    huddles: huddles.map((row) => ({
      ...row,
      endedAt: isoTime(row.endedAt),
      cursorUpdatedAt: isoTime(row.cursorUpdatedAt),
    })),
  };
};

export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
  const { database } = testDatabase;

  return {
    loadHistory: (history: History) => loadHistory(database, history),
    closeThenDeleteEveryTicket: async (): Promise<void> => {
      await database.update(ticket).set({ state: "closed" });
      await database.delete(ticket);
    },
    issueKeyOnFirstNode: async (): Promise<void> => {
      const [first] = await database.select().from(node).orderBy(node.id)
        .limit(1);
      const issued = await issueApiKey(database, {
        integrationClient: "BI",
        permissions: ["tickets:read"],
        scopeNodeId: first.id,
      });
      assertExists(issued);
    },
    countKeys: (): Promise<number> => database.$count(apiKey),
    readStoredHistory: () => readStoredHistory(database),
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
