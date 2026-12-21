import { and, asc, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { decodeCursor, encodeCursor, type Position } from "./cursor.ts";
import type { Database } from "./database.ts";
import { ticket } from "./schema.ts";
import { isInScope, type Scope } from "./scope.ts";
import { presentChange, type Ticket, type Tombstone } from "./tickets.ts";
import { InstantText } from "./time.ts";

/** What a client asks of a sync, as it wrote it. */
export type SyncQuery = Readonly<{
  updated_after?: string;
  cursor?: string;
  limit?: string;
}>;

export type SyncPage = Readonly<{
  /** Tickets and tombstones, from the oldest change to the latest. */
  data: ReadonlyArray<Ticket | Tombstone>;
  /** Where to continue from or, once there is no more, where the next sync starts. */
  next_cursor: string;
  has_more: boolean;
}>;

type Invalid = Readonly<{ error: string }>;

type SyncRequest = Readonly<{ after: Position; limit: number }>;

// The same as v1's, so that a client that migrates keeps its page size.
const DEFAULT_LIMIT = 50;
const MAXIMUM_LIMIT = 200;

const Limit = z.coerce.number().int().min(1).max(MAXIMUM_LIMIT)
  .default(DEFAULT_LIMIT);

// Before any ticket.
const BEGINNING: Position = { updatedAt: "0001-01-01T00:00:00Z", id: 0 };

const CURSOR_ERRORS = {
  "malformed":
    "The cursor is malformed or was changed. Send the `next_cursor` of a previous response exactly as it was returned.",
  "from another scope":
    "The cursor was returned to an API key with another scope. Start a new sync, without a cursor, to collect every ticket of this one.",
} as const;

/** Where a sync starts: strictly after a time, whatever the id of the tickets changed at it. */
const startAfter = (updatedAt: string): Position => ({
  updatedAt,
  id: Number.MAX_SAFE_INTEGER,
});

const readRequest = async (
  scope: Scope,
  { updated_after, cursor, limit }: SyncQuery,
): Promise<SyncRequest | Invalid> => {
  const parsedLimit = Limit.safeParse(limit);
  if (!parsedLimit.success) {
    return {
      error: `\`limit\` must be a whole number from 1 to ${MAXIMUM_LIMIT}.`,
    };
  }
  const withLimit = (after: Position): SyncRequest => ({
    after,
    limit: parsedLimit.data,
  });

  if (cursor !== undefined && updated_after !== undefined) {
    return {
      error:
        "Send either `updated_after`, to start a sync, or `cursor`, to continue one, not both.",
    };
  }
  if (cursor !== undefined) {
    const decoded = await decodeCursor(scope, cursor);
    return decoded.outcome === "read"
      ? withLimit(decoded.position)
      : { error: CURSOR_ERRORS[decoded.outcome] };
  }
  if (updated_after !== undefined) {
    const start = InstantText.safeParse(updated_after);
    return start.success ? withLimit(startAfter(start.data)) : {
      error:
        "`updated_after` must be an ISO 8601 time with its offset, such as `2026-09-01T08:00:00Z`. In a URL, write the `+` of an offset as `%2B`.",
    };
  }
  return withLimit(BEGINNING);
};

/**
 * The time before which every change is committed, so that none can appear there any more.
 *
 * A change takes its update time from the clock when it is written, so never earlier than the start
 * of its transaction: the oldest transaction still open is the limit. This reader's own is left out.
 */
const readSettledTime = async (database: Database): Promise<string> => {
  const [{ settled }] = await database.execute<{ settled: string }>(sql`
    SELECT LEAST(statement_timestamp(), min(xact_start))::text AS settled
    FROM pg_stat_activity
    WHERE datname = current_database()
      AND backend_type = 'client backend'
      AND pid <> pg_backend_pid()
  `);
  return settled;
};

const isAfter = ({ updatedAt, id }: Position) =>
  sql`(${ticket.updatedAt}, ${ticket.id}) > (${updatedAt}::timestamptz, ${id}::bigint)`;

/**
 * Reads the next page of a scope's changes, each ticket or tombstone in its latest version, or tells
 * the client what to correct in its query.
 *
 * Never call it in a REPEATABLE READ or SERIALIZABLE transaction: its two reads would share one
 * snapshot, and a change committed between them would be lost (ADR 0005).
 */
export const syncTickets = async (
  database: Database,
  scope: Scope,
  query: SyncQuery,
): Promise<Readonly<{ page: SyncPage }> | Invalid> => {
  const request = await readRequest(scope, query);
  if ("error" in request) return request;
  const { after, limit } = request;

  // In this order, as two statements: a transaction that commits in between is seen by the second.
  // The other way round, its change would be missing from the rows and no longer hold the time back.
  const settled = await readSettledTime(database);
  const rows = await database.select().from(ticket)
    .where(
      and(isInScope(scope), isAfter(after), lt(ticket.updatedAt, settled)),
    )
    .orderBy(asc(ticket.updatedAt), asc(ticket.id))
    // One more than asked, to know whether there is more.
    .limit(limit + 1);

  const changes = rows.slice(0, limit);
  return {
    page: {
      data: changes.map(presentChange),
      // Also once there is no more: the next sync starts from it.
      next_cursor: await encodeCursor(scope, changes.at(-1) ?? after),
      has_more: rows.length > limit,
    },
  };
};
