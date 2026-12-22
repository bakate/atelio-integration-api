import { and, asc, lt, sql } from "drizzle-orm";
import { z } from "zod";
import {
  decodeCursor,
  type DecodedCursor,
  encodeCursor,
  type Position,
} from "./cursor.ts";
import type { Database } from "./database.ts";
import { ticket } from "./schema.ts";
import { isInScope, type Scope } from "./scope.ts";
import { readSettledTime } from "./settled-time.ts";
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

type SyncRequest = Readonly<
  { after: Position; limit: number; syncStartedAt: Temporal.Instant }
>;

// The same as v1's, so that a client that migrates keeps its page size.
export const DEFAULT_LIMIT = 50;
export const MAXIMUM_LIMIT = 200;

const Limit = z.coerce.number().int().min(1).max(MAXIMUM_LIMIT)
  .default(DEFAULT_LIMIT);

// Before any ticket.
const BEGINNING: Position = { updatedAt: "0001-01-01T00:00:00Z", id: 0 };

const CURSOR_ERRORS = {
  "malformed":
    "The cursor is malformed or was changed. Send the `next_cursor` of a previous response exactly as it was returned.",
  "from another scope":
    "The cursor was returned to an API key with another scope. Start a new sync, without a cursor, to collect every ticket of this one.",
} as const satisfies Record<Exclude<DecodedCursor["outcome"], "read">, string>;

/** Every reason a sync request is refused, as the client reads it. */
export const SYNC_REQUEST_ERRORS = {
  limit: `\`limit\` must be a whole number from 1 to ${MAXIMUM_LIMIT}.`,
  "cursor and updated_after":
    "Send either `updated_after`, to start a sync, or `cursor`, to continue one, not both.",
  "malformed cursor": CURSOR_ERRORS["malformed"],
  "cursor from another scope": CURSOR_ERRORS["from another scope"],
  updated_after:
    "`updated_after` must be an ISO 8601 time with its offset, such as `2026-09-01T08:00:00Z`. In a URL, write the `+` of an offset as `%2B`.",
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
    return { error: SYNC_REQUEST_ERRORS.limit };
  }
  const requestFrom = (
    after: Position,
    syncStartedAt = Temporal.Now.instant(),
  ): SyncRequest => ({ after, limit: parsedLimit.data, syncStartedAt });

  if (cursor !== undefined && updated_after !== undefined) {
    return { error: SYNC_REQUEST_ERRORS["cursor and updated_after"] };
  }
  if (cursor !== undefined) {
    const decoded = await decodeCursor(scope, cursor);
    return decoded.outcome === "read"
      ? requestFrom(decoded.position, decoded.syncStartedAt)
      : { error: CURSOR_ERRORS[decoded.outcome] };
  }
  if (updated_after !== undefined) {
    const start = InstantText.safeParse(updated_after);
    return start.success
      ? requestFrom(startAfter(start.data))
      : { error: SYNC_REQUEST_ERRORS.updated_after };
  }
  return requestFrom(BEGINNING);
};

const isAfter = ({ updatedAt, id }: Position) =>
  sql`(${ticket.updatedAt}, ${ticket.id}) > (${updatedAt}::timestamptz, ${id}::bigint)`;

/**
 * Reads the next page of a scope's changes, each ticket or tombstone in its latest version, and how
 * long the sync took once that page ends it, or tells the client what to correct in its query.
 *
 * Never call it in a REPEATABLE READ or SERIALIZABLE transaction: its two reads would share one
 * snapshot, and a change committed between them would be lost (ADR 0005).
 */
export const syncTickets = async (
  database: Database,
  scope: Scope,
  query: SyncQuery,
): Promise<
  Readonly<{ page: SyncPage; syncDuration?: Temporal.Duration }> | Invalid
> => {
  const request = await readRequest(scope, query);
  if ("error" in request) return request;
  const { after, limit, syncStartedAt } = request;

  const settled = await readSettledTime(database);
  const rows = await database.select().from(ticket)
    .where(
      and(isInScope(scope), isAfter(after), lt(ticket.updatedAt, settled)),
    )
    .orderBy(asc(ticket.updatedAt), asc(ticket.id))
    // One more than asked, to know whether there is more.
    .limit(limit + 1);

  const changes = rows.slice(0, limit);
  const hasMore = rows.length > limit;
  return {
    page: {
      data: changes.map(presentChange),
      // Also once there is no more: the next sync starts from it.
      next_cursor: await encodeCursor(scope, {
        position: changes.at(-1) ?? after,
        // Only while the sync goes on: the cursor kept from a sync that ended has none, so the next
        // sync is timed from its own start (ADR 0011).
        syncStartedAt: hasMore ? syncStartedAt : undefined,
      }),
      has_more: hasMore,
    },
    syncDuration: hasMore
      ? undefined
      : syncStartedAt.until(Temporal.Now.instant()),
  };
};
