import { assertEquals } from "@std/assert";
import { sql } from "drizzle-orm";
import { connect, type Database } from "../src/database.ts";
import {
  apiKey,
  huddle,
  member,
  node,
  reportIdempotencyKey,
  ticket,
} from "../src/schema.ts";

export const TEST_DATABASE_URL = Deno.env.get("TEST_DATABASE_URL") ??
  "postgres://atelio:atelio@localhost:5433/app_test";

class Rollback extends Error {}

export type TestDatabase =
  & Readonly<{ database: Database }>
  & AsyncDisposable;

export const openTestDatabase = async (): Promise<TestDatabase> => {
  const { database, close } = connect(TEST_DATABASE_URL);
  const opened = Promise.withResolvers<Database>();
  const ended = Promise.withResolvers<void>();

  const closed = database
    .transaction(async (transaction) => {
      opened.resolve(transaction);
      await ended.promise;
      throw new Rollback();
    })
    .catch((error) => {
      if (!(error instanceof Rollback)) opened.reject(error);
    })
    .finally(close);

  return {
    database: await opened.promise,
    [Symbol.asyncDispose]: () => {
      ended.resolve();
      return closed;
    },
  };
};

export type OpenTransaction = Readonly<
  { database: Database; commit: () => Promise<void> }
>;

export type SharedTestDatabase =
  & TestDatabase
  & Readonly<{ openTransaction: () => Promise<OpenTransaction> }>;

// Its rows are committed, so that several transactions see them, then emptied when the scenario ends.
export const openSharedTestDatabase = async (): Promise<SharedTestDatabase> => {
  const { database, close } = connect(TEST_DATABASE_URL);
  const commits: Array<() => Promise<void>> = [];

  // Never empties a database it did not fill, should TEST_DATABASE_URL name the wrong one.
  const nodesAlreadyThere = await database.$count(node);
  if (nodesAlreadyThere > 0) await close();
  assertEquals(
    nodesAlreadyThere,
    0,
    "The test database is not empty: an interrupted run may have left its rows. Empty its tables api_key, huddle, member, report_idempotency_key, ticket and node.",
  );

  return {
    database,
    openTransaction: async () => {
      const opened = Promise.withResolvers<Database>();
      const ended = Promise.withResolvers<void>();
      const committed = database.transaction(async (transaction) => {
        opened.resolve(transaction);
        await ended.promise;
      });
      const commit = () => {
        ended.resolve();
        return committed;
      };
      commits.push(commit);
      return { database: await opened.promise, commit };
    },
    [Symbol.asyncDispose]: async () => {
      // A transaction left open by a failed scenario would block the rest.
      await Promise.allSettled(commits.map((commit) => commit()));
      await database.execute(
        sql`TRUNCATE ${apiKey}, ${huddle}, ${member}, ${reportIdempotencyKey}, ${ticket}, ${node}`,
      );
      await close();
    },
  };
};
