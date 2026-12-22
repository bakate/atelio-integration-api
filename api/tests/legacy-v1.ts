import { sql } from "drizzle-orm";
import { createApp } from "../src/app.ts";
import { connect, type Database } from "../src/database.ts";
import { TEST_DATABASE_URL } from "./test-database.ts";
import { findFreePort } from "./v1-service.ts";

const LEGACY_DIRECTORY = new URL("../../legacy/", import.meta.url);
const START_ATTEMPTS = 100;
const START_INTERVAL_MILLISECONDS = 200;

const V1_TIMEOUT_MILLISECONDS = 10_000;

type LegacySettings = Readonly<{
  databaseUrl: string;
  /** As v1 reads them: `<organisation id>=<token>`, separated by commas. */
  organisationTokens: string;
}>;

const withConnection = async (
  url: string,
  work: (database: Database) => Promise<unknown>,
): Promise<void> => {
  const { database, close } = connect(url);
  try {
    await work(database);
  } finally {
    await close();
  }
};

/**
 * A database of its own, migrated by the legacy migrations, for a v1 that runs in its own process
 * and so cannot see the rows of a transaction.
 */
const createLegacyDatabase = async () => {
  const name = `app_scratch_${crypto.randomUUID().replaceAll("-", "")}`;
  await withConnection(
    TEST_DATABASE_URL,
    (server) => server.execute(sql`CREATE DATABASE ${sql.identifier(name)}`),
  );
  const url = new URL(`/${name}`, TEST_DATABASE_URL).href;
  const drop = () =>
    withConnection(
      TEST_DATABASE_URL,
      (server) =>
        server.execute(sql`DROP DATABASE ${sql.identifier(name)} WITH (FORCE)`),
    );

  const { success } = await manageLegacy(
    { databaseUrl: url, organisationTokens: "" },
    "migrate",
  ).output();
  if (!success) {
    await drop();
    throw new Error("The legacy migrations failed");
  }
  return { url, drop };
};

const manageLegacy = (
  { databaseUrl, organisationTokens }: LegacySettings,
  ...parameters: ReadonlyArray<string>
) =>
  new Deno.Command("uv", {
    args: ["run", "--locked", "python", "manage.py", ...parameters],
    cwd: LEGACY_DIRECTORY,
    env: {
      DATABASE_URL: databaseUrl,
      DJANGO_SECRET_KEY: "scratch",
      ORGANISATION_TOKENS: organisationTokens,
    },
    stdout: "null",
    stderr: "inherit",
  });

const waitUntilAnswering = async (url: string): Promise<void> => {
  for (let attempt = 0; attempt < START_ATTEMPTS; attempt++) {
    try {
      await (await fetch(url)).body?.cancel();
      return;
    } catch {
      await new Promise((resolve) =>
        setTimeout(resolve, START_INTERVAL_MILLISECONDS)
      );
    }
  }
  throw new Error("v1 did not start");
};

/** Serves the real v1 on a free port, until stopped. */
const startV1 = async (settings: LegacySettings) => {
  const port = findFreePort();
  const url = `http://127.0.0.1:${port}`;
  const process = manageLegacy(
    settings,
    "runserver",
    "--noreload",
    String(port),
  ).spawn();
  const stop = async (): Promise<void> => {
    process.kill();
    await process.status;
  };
  try {
    await waitUntilAnswering(`${url}/v1/tickets`);
  } catch (error) {
    await stop();
    throw error;
  }
  return { url, stop };
};

export type EntryPoint =
  & Readonly<{ url: string; database: Database }>
  & AsyncDisposable;

/**
 * Serves the entry point with the real v1 behind it, both on a migrated database of their own,
 * dropped once disposed. Rows written to `database` are committed, so v1 sees them.
 */
export const startEntryPoint = async (
  { organisationTokens }: Readonly<{ organisationTokens: string }>,
): Promise<EntryPoint> => {
  await using resources = new AsyncDisposableStack();

  const legacyDatabase = await createLegacyDatabase();
  resources.defer(legacyDatabase.drop);
  const v1 = await startV1({
    databaseUrl: legacyDatabase.url,
    organisationTokens,
  });
  resources.defer(v1.stop);
  const { database, close } = connect(legacyDatabase.url);
  resources.defer(close);
  const app = createApp(database, {
    url: v1.url,
    timeoutMilliseconds: V1_TIMEOUT_MILLISECONDS,
  });
  const server = Deno.serve({ port: 0, onListen: () => {} }, app.fetch);
  resources.defer(() => server.shutdown());

  const owned = resources.move();
  return {
    url: `http://127.0.0.1:${server.addr.port}`,
    database,
    [Symbol.asyncDispose]: () => owned.disposeAsync(),
  };
};
