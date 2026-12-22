import { type SQL, sql } from "drizzle-orm";
import { ticket } from "../src/schema.ts";
import { checkSettledTimeIsVisible } from "../src/settled-time.ts";
import { openTestDatabase } from "./test-database.ts";

export type PostgresRole = "v1_service" | "v2_service";

const PRIVILEGES_TO_WRITE_TICKETS = {
  "granted on tickets": (role: SQL) =>
    sql`GRANT SELECT, INSERT, UPDATE, DELETE ON ${ticket} TO ${role}`,
  "granted on every table, as on Neon": (role: SQL) =>
    sql`GRANT pg_write_all_data TO ${role}`,
} as const;

export type PrivilegesToWriteTickets = keyof typeof PRIVILEGES_TO_WRITE_TICKETS;

/** PostgreSQL roles, created in the scenario's transaction, so undone with it. */
export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
  const { database } = testDatabase;
  const created = new Set<PostgresRole>();

  const createRole = async (role: PostgresRole): Promise<SQL> => {
    const identifier = sql.identifier(role);
    if (!created.has(role)) {
      await database.execute(sql`CREATE ROLE ${identifier} LOGIN`);
      created.add(role);
    }
    return sql`${identifier}`;
  };

  return {
    givenV1WritesTicketsAs: async (
      role: PostgresRole,
      privileges: PrivilegesToWriteTickets,
    ) => {
      await database.execute(
        PRIVILEGES_TO_WRITE_TICKETS[privileges](await createRole(role)),
      );
    },
    givenRoleCanReadAllStatistics: async (role: PostgresRole) => {
      await database.execute(
        sql`GRANT pg_read_all_stats TO ${await createRole(role)}`,
      );
    },
    /** v2's refusal to start, or undefined once it starts. */
    startV2As: async (role: PostgresRole): Promise<string | undefined> => {
      await database.execute(sql`SET LOCAL ROLE ${await createRole(role)}`);
      try {
        await checkSettledTimeIsVisible(database);
        return undefined;
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      } finally {
        await database.execute(sql`RESET ROLE`);
      }
    },
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
