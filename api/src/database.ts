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

const LOCAL_DATABASE_URL = "postgres://atelio:atelio@localhost:5433/app";

/** The database the environment names, or the local one. */
export const databaseUrl = (): string =>
  Deno.env.get("DATABASE_URL") ?? LOCAL_DATABASE_URL;

export const connect = (url: string): Connection => {
  const client = postgres(url);
  return { database: drizzle(client, { schema }), close: () => client.end() };
};
