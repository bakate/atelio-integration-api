import type { ExtractTablesWithRelations } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import {
  drizzle,
  type PostgresJsQueryResultHKT,
} from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { z } from "zod";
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

export const LOCAL_DATABASE_URL = "postgres://atelio:atelio@localhost:5433/app";

const DatabaseUrl = z.url({
  protocol: /^postgres(ql)?$/,
  error: "DATABASE_URL must be a postgres:// connection string.",
}).optional();

export type DatabaseTarget = Readonly<{ url: string; announcement: string }>;

// Only the host and the database: the user, the password and the options stay out of the terminal.
const describeDatabase = (url: string): string => {
  const { host, pathname } = new URL(url);
  return `the database ${decodeURIComponent(pathname.slice(1))} on ${host}`;
};

export const nameDatabaseTarget = (
  setting: string | undefined,
): DatabaseTarget => {
  const url = DatabaseUrl.parse(setting);
  return url
    ? {
      url,
      announcement: `Writing to ${describeDatabase(url)}, from DATABASE_URL.`,
    }
    : {
      url: LOCAL_DATABASE_URL,
      announcement: `Writing to ${
        describeDatabase(LOCAL_DATABASE_URL)
      }, the local default, because DATABASE_URL is not set.`,
    };
};

const configuredTarget = (): DatabaseTarget =>
  nameDatabaseTarget(Deno.env.get("DATABASE_URL"));

/** The database the environment names, or the local one. */
export const databaseUrl = (): string => configuredTarget().url;

export const connect = (url: string): Connection => {
  const client = postgres(url);
  return { database: drizzle(client, { schema }), close: () => client.end() };
};

export const connectNamingTarget = (): Connection => {
  const { url, announcement } = configuredTarget();
  console.error(announcement);
  return connect(url);
};
