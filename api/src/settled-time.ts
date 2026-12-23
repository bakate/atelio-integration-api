import { and, asc, desc, getTableName, lt, type SQL, sql } from "drizzle-orm";
import type { Database } from "./database.ts";
import { isAfter, type Position } from "./position.ts";
import { ticket } from "./schema.ts";
import { isInScope, type Scope } from "./scope.ts";

type StoredTicket = typeof ticket.$inferSelect;

// Everything here rests on pg_stat_activity, which hides the transactions of other roles from a role
// without the privileges of pg_read_all_stats: their xact_start reads as NULL, and min() skips it.

/**
 * A change takes its update time from the clock when it is written, so never earlier than the start
 * of its transaction: the oldest transaction still open is the limit. This reader's own is left out.
 * It never goes back: a transaction that opens later starts later.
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

// The settled time is read first, then the changes, as two statements: a transaction that commits in
// between is seen by the second read. The other way round, its change would be missing from the rows
// and no longer hold the time back. In REPEATABLE READ or SERIALIZABLE, both reads would share one
// snapshot, and that change would be lost (ADR 0005).
const settledChangesAfter = async (
  database: Database,
  { scope, after }: Readonly<{ scope: Scope; after: Position }>,
): Promise<SQL | undefined> =>
  and(
    isInScope(scope),
    isAfter(after),
    lt(ticket.updatedAt, await readSettledTime(database)),
  );

type SettledRead = Readonly<{ scope: Scope; after: Position }>;

/** The changes of the scope after a position, oldest first, none committed late behind them. */
export const readSettledChanges = async (
  database: Database,
  { scope, after, limit }: SettledRead & Readonly<{ limit: number }>,
): Promise<ReadonlyArray<StoredTicket>> =>
  database.select().from(ticket)
    .where(await settledChangesAfter(database, { scope, after }))
    .orderBy(asc(ticket.updatedAt), asc(ticket.id))
    .limit(limit);

/** The position of the scope's latest settled change after a position, or that position. */
export const readSettledPosition = async (
  database: Database,
  { scope, after }: SettledRead,
): Promise<Position> => {
  const [latest] = await database
    .select({ updatedAt: ticket.updatedAt, id: ticket.id })
    .from(ticket)
    .where(await settledChangesAfter(database, { scope, after }))
    .orderBy(desc(ticket.updatedAt), desc(ticket.id))
    .limit(1);
  return latest ?? after;
};

/** Whether every change up to a position is committed: one past the settled time was built by hand. */
export const isSettled = async (
  database: Database,
  { updatedAt }: Position,
): Promise<boolean> =>
  Temporal.Instant.compare(
    Temporal.Instant.from(updatedAt),
    Temporal.Instant.from(await readSettledTime(database)),
  ) < 0;

type ConnectedRole = Readonly<{
  role: string;
  onReadReplica: boolean;
  readsAllStatistics: boolean;
}>;

const readConnectedRole = async (
  database: Database,
): Promise<ConnectedRole> => {
  const [connectedRole] = await database.execute<ConnectedRole>(sql`
    SELECT current_user AS role,
      pg_is_in_recovery() AS "onReadReplica",
      pg_has_role(current_user, 'pg_read_all_stats', 'USAGE') AS "readsAllStatistics"
  `);
  return connectedRole;
};

const TICKET_TABLE = getTableName(ticket);

// Superusers are left out: on Neon the only one is the provider's cloud_admin, which never writes
// tickets, and locally v2 connects as the superuser, which sees every session.
const readHiddenWriters = async (
  database: Database,
): Promise<ReadonlyArray<string>> => {
  const rows = await database.execute<{ role: string }>(sql`
    SELECT rolname AS role
    FROM pg_roles
    WHERE rolcanlogin
      AND NOT rolsuper
      AND has_table_privilege(oid, ${TICKET_TABLE}::text, 'INSERT, UPDATE, DELETE')
      AND NOT pg_has_role(current_user, oid, 'USAGE')
    ORDER BY rolname
  `);
  return rows.map(({ role }) => role);
};

export const checkSettledTimeIsVisible = async (
  database: Database,
): Promise<void> => {
  const { role, onReadReplica, readsAllStatistics } = await readConnectedRole(
    database,
  );
  if (onReadReplica) {
    throw new Error(
      "v2 is connected to a read replica, which does not show the transactions still open on the primary, so a sync would lose the changes they commit late (ADR 0005). Set DATABASE_URL to the primary.",
    );
  }
  if (readsAllStatistics) return;

  const hiddenWriters = await readHiddenWriters(database);
  if (hiddenWriters.length > 0) {
    throw new Error(
      `v2 connects as the PostgreSQL role ${role}, which cannot see the transactions of the roles that write tickets: ${
        hiddenWriters.join(", ")
      }. A sync would lose the changes they commit late (ADR 0005). Connect v1 and v2 with the same role, or run \`GRANT pg_read_all_stats TO ${role}\`.`,
    );
  }
};
