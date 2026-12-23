import {
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  inArray,
  sql,
} from "drizzle-orm";
import type { Database } from "./database.ts";
import { CATEGORIES, huddle, ticket } from "./schema.ts";
import { isInScope, type Permission, type Scope } from "./scope.ts";
import { isAfter, type Position, startAfter } from "./position.ts";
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

/** What the huddle of a zone reviews today, each group in SQCDP order, then the oldest first. */
export type CurrentHuddle = Readonly<{
  new: ReadonlyArray<Ticket>;
  stalled: ReadonlyArray<Ticket>;
  verification_due: ReadonlyArray<Ticket>;
  deleted: ReadonlyArray<DeletedTicket>;
  other_count: number;
}>;

const REVIEWED = ["new", "stalled", "verification_due", "deleted"] as const;

type Group = (typeof REVIEWED)[number] | "other" | "deleted before";

const readLastHuddlePosition = async (
  database: Database,
  { nodeId }: Scope,
): Promise<Position | undefined> => {
  const [last] = await database
    .select({ updatedAt: huddle.cursorUpdatedAt, id: huddle.cursorTicketId })
    .from(huddle)
    .where(eq(huddle.nodeId, nodeId))
    .orderBy(desc(huddle.endedAt), desc(huddle.id))
    .limit(1);
  return last;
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
  const since = await readLastHuddlePosition(database, scope) ??
    startAfter(now.subtract(FIRST_HUDDLE_COVERS).toString());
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
  };
};
