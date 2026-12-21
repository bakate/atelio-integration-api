import type { ExtractTablesWithRelations } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import {
  drizzle,
  type PostgresJsQueryResultHKT,
} from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.ts";

/** The database, or a transaction in it. */
export type Database = PgDatabase<
  PostgresJsQueryResultHKT,
  typeof schema,
  ExtractTablesWithRelations<typeof schema>
>;

export type Connection = Readonly<
  { database: Database; close: () => Promise<void> }
>;

export const connect = (url: string): Connection => {
  const client = postgres(url);
  return { database: drizzle(client, { schema }), close: () => client.end() };
};
