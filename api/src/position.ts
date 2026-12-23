import { sql } from "drizzle-orm";
import { ticket } from "./schema.ts";

/**
 * How far a sync has read: every change up to this update time and, at that very time, up to this
 * ticket id. The time can be written as PostgreSQL does or in ISO 8601: the cursor holds the latter.
 */
export type Position = Readonly<{ updatedAt: string; id: number }>;

// Strictly after the time, whatever the id of the tickets changed at it.
export const startAfter = (updatedAt: string): Position => ({
  updatedAt,
  id: Number.MAX_SAFE_INTEGER,
});

export const isAfter = ({ updatedAt, id }: Position) =>
  sql`(${ticket.updatedAt}, ${ticket.id}) > (${updatedAt}::timestamptz, ${id}::bigint)`;
