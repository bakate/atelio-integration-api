import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  inArray,
  lt,
  sql,
} from "drizzle-orm";
import { decodeCursor, type DecodedCursor, encodeCursor } from "./cursor.ts";
import type { Database } from "./database.ts";
import type { Member } from "./members.ts";
import { CATEGORIES, huddle, member, ticket } from "./schema.ts";
import { isInScope, type Permission, type Scope } from "./scope.ts";
import { isAfter, type Position, startAfter } from "./position.ts";
import { readSettledTime } from "./settled-time.ts";
import { presentTicket, type Ticket } from "./tickets.ts";
import { isoTime } from "./time.ts";

export const HUDDLES_RUN: Permission = "huddles:run";

// Neither depends on the last huddle: a ticket stays stalled, or its verification due, until it moves.
export const STALLED_AFTER = Temporal.Duration.from({ hours: 3 * 24 });
export const VERIFICATION_DUE_AFTER = Temporal.Duration.from({ hours: 7 * 24 });

export const FIRST_HUDDLE_COVERS = Temporal.Duration.from({ hours: 7 * 24 });

export type DeletedTicket = Readonly<{
  id: number;
  node_id: number;
  category: Ticket["category"];
  title: string;
  deleted_at: string;
}>;

export type EndedHuddle = Readonly<{
  ended_at: string;
  ran_by: Readonly<{ id: number; name: string }>;
}>;

/** What the huddle of a zone reviews today, each group in SQCDP order, then the oldest first. */
export type CurrentHuddle = Readonly<{
  new: ReadonlyArray<Ticket>;
  stalled: ReadonlyArray<Ticket>;
  verification_due: ReadonlyArray<Ticket>;
  deleted: ReadonlyArray<DeletedTicket>;
  other_count: number;
  last_huddle: EndedHuddle | null;
  cursor: string;
}>;

const REVIEWED = ["new", "stalled", "verification_due", "deleted"] as const;

type Group = (typeof REVIEWED)[number] | "other" | "deleted before";

type LastHuddle = Readonly<{ position: Position; ended: EndedHuddle }>;

const readLastHuddle = async (
  database: Database,
  { nodeId }: Scope,
): Promise<LastHuddle | undefined> => {
  const [last] = await database
    .select({
      updatedAt: huddle.cursorUpdatedAt,
      id: huddle.cursorTicketId,
      endedAt: huddle.endedAt,
      ranById: member.id,
      ranByName: member.name,
    })
    .from(huddle)
    .innerJoin(member, eq(member.id, huddle.ranById))
    .where(eq(huddle.nodeId, nodeId))
    .orderBy(desc(huddle.endedAt), desc(huddle.id))
    .limit(1);
  return last && {
    position: { updatedAt: last.updatedAt, id: last.id },
    ended: {
      ended_at: isoTime(last.endedAt),
      ran_by: { id: last.ranById, name: last.ranByName },
    },
  };
};

// Stops before the oldest transaction still open, as a sync does, so that a change it commits late
// lands after the cursor and comes at the next huddle (ADR 0005). Read it before the groups.
const readReachedPosition = async (
  database: Database,
  { scope, since }: Readonly<{ scope: Scope; since: Position }>,
): Promise<Position> => {
  const settled = await readSettledTime(database);
  const [latest] = await database
    .select({ updatedAt: ticket.updatedAt, id: ticket.id })
    .from(ticket)
    .where(
      and(isInScope(scope), isAfter(since), lt(ticket.updatedAt, settled)),
    )
    .orderBy(desc(ticket.updatedAt), desc(ticket.id))
    .limit(1);
  return latest ?? since;
};

const isReportedAfter = ({ updatedAt, id }: Position) =>
  sql`(${ticket.reportedAt}, ${ticket.id}) > (${updatedAt}::timestamptz, ${id}::bigint)`;

// One group per ticket: a ticket reported since the last huddle is new, even when already stalled.
const groupOf = (
  { since, now }: Readonly<{ since: Position; now: Temporal.Instant }>,
) =>
  sql<Group>`CASE
    WHEN ${ticket.deletedAt} IS NOT NULL THEN
      CASE WHEN ${isAfter(since)} THEN 'deleted' ELSE 'deleted before' END
    WHEN ${isReportedAfter(since)} THEN 'new'
    WHEN ${ticket.state} = 'taken_on'
      AND ${ticket.updatedAt} < ${
    now.subtract(STALLED_AFTER).toString()
  }::timestamptz
      THEN 'stalled'
    WHEN ${ticket.state} = 'resolved'
      AND ${ticket.updatedAt} <= ${
    now.subtract(VERIFICATION_DUE_AFTER).toString()
  }::timestamptz
      THEN 'verification_due'
    ELSE 'other'
  END`;

const presentDeleted = (
  row: typeof ticket.$inferSelect,
): DeletedTicket => ({
  id: row.id,
  node_id: row.nodeId,
  category: row.category,
  title: row.title,
  // A tombstone's update time is its deletion time (ADR 0007).
  deleted_at: isoTime(row.updatedAt),
});

export const readCurrentHuddle = async (
  database: Database,
  { scope, now }: Readonly<{ scope: Scope; now: Temporal.Instant }>,
): Promise<CurrentHuddle> => {
  const lastHuddle = await readLastHuddle(database, scope);
  const since = lastHuddle?.position ??
    startAfter(now.subtract(FIRST_HUDDLE_COVERS).toString());
  const reached = await readReachedPosition(database, { scope, since });
  const classified = database
    .select({
      ...getTableColumns(ticket),
      group: groupOf({ since, now }).as("huddle_group"),
    })
    .from(ticket)
    .where(isInScope(scope))
    .as("classified");

  const reviewed = await database.select().from(classified)
    .where(inArray(classified.group, [...REVIEWED]))
    .orderBy(
      sql`array_position(ARRAY[${
        sql.join(CATEGORIES.map((category) => sql`${category}`), sql`, `)
      }]::text[], ${classified.category})`,
      asc(classified.reportedAt),
      asc(classified.id),
    );
  const [{ others }] = await database.select({ others: count() })
    .from(classified)
    .where(eq(classified.group, "other"));

  const byGroup = Map.groupBy(reviewed, ({ group }) => group);
  const rowsOf = (group: (typeof REVIEWED)[number]) => byGroup.get(group) ?? [];
  return {
    new: rowsOf("new").map(presentTicket),
    stalled: rowsOf("stalled").map(presentTicket),
    verification_due: rowsOf("verification_due").map(presentTicket),
    deleted: rowsOf("deleted").map(presentDeleted),
    other_count: others,
    last_huddle: lastHuddle?.ended ?? null,
    cursor: await encodeCursor(scope, { position: reached }),
  };
};

export type HuddleEnding =
  | Readonly<{ outcome: "ended" | "nothing new"; huddle: EndedHuddle }>
  | Readonly<{ outcome: Exclude<DecodedCursor["outcome"], "read"> | "ahead" }>;

// The settled time never goes back, so every cursor a huddle returned lies before it. One past it was
// built by hand, and would hide every later ticket from the zone's huddles, its cursors only moving on.
const isAhead = async (
  database: Database,
  { updatedAt }: Position,
): Promise<boolean> =>
  Temporal.Instant.compare(
    Temporal.Instant.from(updatedAt),
    Temporal.Instant.from(await readSettledTime(database)),
  ) >= 0;

const hasReached = ({ updatedAt, id }: Position) =>
  sql`(${huddle.cursorUpdatedAt}, ${huddle.cursorTicketId}) >= (${updatedAt}::timestamptz, ${id}::bigint)`;

/**
 * Records the huddle only when its cursor goes past the zone's last one, so that ending it again, or
 * from a screen opened before a colleague ended theirs, never brings the next huddle back.
 */
export const endHuddle = async (
  database: Database,
  { scope, ranBy, cursor, now }: Readonly<
    { scope: Scope; ranBy: Member; cursor: string; now: Temporal.Instant }
  >,
): Promise<HuddleEnding> => {
  const decoded = await decodeCursor(scope, cursor);
  if (decoded.outcome !== "read") return decoded;
  const { position } = decoded;
  if (await isAhead(database, position)) return { outcome: "ahead" };

  const [alreadyReached] = await database.select({ id: huddle.id })
    .from(huddle)
    .where(and(eq(huddle.nodeId, scope.nodeId), hasReached(position)))
    .limit(1);
  if (!alreadyReached) {
    await database.insert(huddle).values({
      nodeId: scope.nodeId,
      ranById: ranBy.id,
      endedAt: now.toString(),
      cursorUpdatedAt: position.updatedAt,
      cursorTicketId: position.id,
    });
  }

  const last = await readLastHuddle(database, scope);
  if (!last) throw new Error("The zone has a huddle: it was just recorded");
  return {
    outcome: alreadyReached ? "nothing new" : "ended",
    huddle: last.ended,
  };
};
