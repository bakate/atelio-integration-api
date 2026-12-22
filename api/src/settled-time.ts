import { getTableName, sql } from "drizzle-orm";
import type { Database } from "./database.ts";
import { ticket } from "./schema.ts";

// Both functions rest on pg_stat_activity, which hides the transactions of other roles from a role
// without the privileges of pg_read_all_stats: their xact_start reads as NULL, and min() skips it.

/**
 * The time before which every change is committed, so that none can appear there any more.
 *
 * A change takes its update time from the clock when it is written, so never earlier than the start
 * of its transaction: the oldest transaction still open is the limit. This reader's own is left out.
 *
 * Read it before the changes, as two statements, never in a REPEATABLE READ or SERIALIZABLE
 * transaction: a transaction that commits in between is then seen by the second read. The other way
 * round, its change would be missing from the rows and no longer hold the time back (ADR 0005).
 */
export const readSettledTime = async (database: Database): Promise<string> => {
  const [{ settled }] = await database.execute<{ settled: string }>(sql`
    SELECT LEAST(statement_timestamp(), min(xact_start))::text AS settled
    FROM pg_stat_activity
    WHERE datname = current_database()
      AND backend_type = 'client backend'
      AND pid <> pg_backend_pid()
  `);
  return settled;
};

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
