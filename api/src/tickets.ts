import { and, asc, isNull } from "drizzle-orm";
import type { Database } from "./database.ts";
import { ticket } from "./schema.ts";
import { isInScope } from "./scope.ts";

/** Lists the tickets of a scope, without its tombstones, from the oldest version to the latest. */
export const listTickets = (database: Database, scopeNodeId: number) =>
  database.select().from(ticket)
    .where(and(isInScope(scopeNodeId), isNull(ticket.deletedAt)))
    .orderBy(asc(ticket.updatedAt), asc(ticket.id));

const isoTime = (time: string): string =>
  Temporal.Instant.from(time).toString();

/** A ticket as v2 represents it. */
export const presentTicket = (row: typeof ticket.$inferSelect) => ({
  id: row.id,
  node_id: row.nodeId,
  category: row.category,
  title: row.title,
  state: row.state,
  reported_at: isoTime(row.reportedAt),
  updated_at: isoTime(row.updatedAt),
});
