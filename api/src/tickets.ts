import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "./database.ts";
import { ticket } from "./schema.ts";
import { isInScope, type Scope } from "./scope.ts";
import { isoTime } from "./time.ts";

type StoredTicket = typeof ticket.$inferSelect;

// What v2 promises its clients, written out so that a change to it is deliberate.

export type Ticket = Readonly<{
  id: number;
  node_id: number;
  category: StoredTicket["category"];
  title: string;
  description: string;
  state: StoredTicket["state"];
  owner_id: number | null;
  reported_at: string;
  updated_at: string;
}>;

export type Tombstone = Readonly<{ id: number; deleted_at: string }>;

export const presentTicket = (row: StoredTicket): Ticket => ({
  id: row.id,
  node_id: row.nodeId,
  category: row.category,
  title: row.title,
  description: row.description,
  state: row.state,
  owner_id: row.ownerId,
  reported_at: isoTime(row.reportedAt),
  updated_at: isoTime(row.updatedAt),
});

export const presentChange = (row: StoredTicket): Ticket | Tombstone =>
  row.deletedAt === null
    ? presentTicket(row)
    : { id: row.id, deleted_at: isoTime(row.deletedAt) };

export const TicketId = z.string().regex(/^[1-9]\d*$/).transform(Number)
  .pipe(z.int());

export const readTicket = async (
  database: Database,
  { scope, id }: Readonly<{ scope: Scope; id: number }>,
): Promise<Ticket | Tombstone | undefined> => {
  const [row] = await database.select().from(ticket)
    .where(and(eq(ticket.id, id), isInScope(scope)));
  return row && presentChange(row);
};
