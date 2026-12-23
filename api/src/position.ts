import { type Column, type SQL, sql } from "drizzle-orm";
import { ticket } from "./schema.ts";

/**
 * How far a sync has read: every change up to this update time and, at that very time, up to this
 * ticket id. The time can be written as PostgreSQL does or in ISO 8601: the cursor holds the latter.
 */
export type Position = Readonly<{ updatedAt: string; id: number }>;

/** The two columns a row is ordered by, as a position: a time, then a ticket id. */
export type PositionColumns = Readonly<{ time: Column; id: Column }>;

export const TICKET_VERSION: PositionColumns = {
  time: ticket.updatedAt,
  id: ticket.id,
};

// Strictly after the time, whatever the id of the tickets changed at it.
export const startAfter = (updatedAt: string): Position => ({
  updatedAt,
  id: Number.MAX_SAFE_INTEGER,
});

const compare = (
  { time, id }: PositionColumns,
  { operator, position }: Readonly<{ operator: SQL; position: Position }>,
): SQL =>
  sql`(${time}, ${id}) ${operator} (${position.updatedAt}::timestamptz, ${position.id}::bigint)`;

export const isAfter = (
  position: Position,
  columns: PositionColumns = TICKET_VERSION,
): SQL => compare(columns, { operator: sql`>`, position });

export const isAtOrAfter = (
  position: Position,
  columns: PositionColumns,
): SQL => compare(columns, { operator: sql`>=`, position });
