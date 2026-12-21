import { connect, type Database } from "../src/database.ts";

const TEST_DATABASE_URL = Deno.env.get("TEST_DATABASE_URL") ??
  "postgres://atelio:atelio@localhost:5433/app_test";

class Rollback extends Error {}

export type TestDatabase =
  & Readonly<{ database: Database }>
  & AsyncDisposable;

/** Opens a transaction of the test database, undone when the scenario ends. */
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
