import { sql } from "drizzle-orm";
import contract from "../../legacy/tests/contract/v1-tickets.json" with {
  type: "json",
};
import { createApp } from "../src/app.ts";
import { connect, type Database } from "../src/database.ts";
import { TEST_DATABASE_URL } from "./test-database.ts";
import { findFreePort } from "./v1-service.ts";

const LEGACY_DIRECTORY = new URL("../../legacy/", import.meta.url);
const START_ATTEMPTS = 100;
const START_INTERVAL_MILLISECONDS = 200;

const COMPARED_HEADERS = ["Content-Type", "WWW-Authenticate"];

type RecordedRequest = Readonly<{
  method: string;
  path: string;
  headers: Readonly<{ Authorization?: string }>;
}>;

export const recordedExchanges = contract.exchanges;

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

// v1 runs in its own process, so it cannot see the rows of a transaction.
const createContractDatabase = async () => {
  const name = `app_contract_${crypto.randomUUID().replaceAll("-", "")}`;
  await withConnection(
    TEST_DATABASE_URL,
    (server) => server.execute(sql`CREATE DATABASE ${sql.identifier(name)}`),
  );
  return {
    url: new URL(`/${name}`, TEST_DATABASE_URL).href,
    drop: () =>
      withConnection(
        TEST_DATABASE_URL,
        (server) =>
          server.execute(
            sql`DROP DATABASE ${sql.identifier(name)} WITH (FORCE)`,
          ),
      ),
  };
};

const manageLegacy = (
  databaseUrl: string,
  ...parameters: ReadonlyArray<string>
) =>
  new Deno.Command("uv", {
    args: ["run", "--locked", "python", "manage.py", ...parameters],
    cwd: LEGACY_DIRECTORY,
    env: {
      DATABASE_URL: databaseUrl,
      DJANGO_SECRET_KEY: "contract",
      ORGANISATION_TOKENS: contract.given.organisation_tokens,
    },
    stdout: "null",
    stderr: "inherit",
  });

const insertRecordedRows = async (database: Database): Promise<void> => {
  const { nodes, tickets } = contract.given;
  await database.execute(
    sql`INSERT INTO node SELECT * FROM json_populate_recordset(NULL::node, ${
      JSON.stringify(nodes)
    }::json)`,
  );
  await database.execute(
    sql`INSERT INTO ticket SELECT * FROM json_populate_recordset(NULL::ticket, ${
      JSON.stringify(tickets)
    }::json)`,
  );
};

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

const startV1 = async (databaseUrl: string) => {
  const port = findFreePort();
  const url = `http://127.0.0.1:${port}`;
  const process = manageLegacy(
    databaseUrl,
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

export const createSystemUnderTest = async () => {
  await using resources = new AsyncDisposableStack();

  const contractDatabase = await createContractDatabase();
  resources.defer(contractDatabase.drop);
  const { success } = await manageLegacy(contractDatabase.url, "migrate")
    .output();
  if (!success) throw new Error("The legacy migrations failed");
  await withConnection(contractDatabase.url, insertRecordedRows);

  const v1 = await startV1(contractDatabase.url);
  resources.defer(v1.stop);
  const { database, close } = connect(contractDatabase.url);
  resources.defer(close);
  const app = createApp(database, { url: v1.url, timeoutMilliseconds: 10_000 });
  const entryPoint = Deno.serve({ port: 0, onListen: () => {} }, app.fetch);
  resources.defer(() => entryPoint.shutdown());

  const owned = resources.move();
  return {
    replay: async ({ method, path, headers }: RecordedRequest) => {
      const answer = await fetch(
        `http://127.0.0.1:${entryPoint.addr.port}${path}`,
        { method, headers: { ...headers } },
      );
      return {
        status: answer.status,
        headers: Object.fromEntries(
          COMPARED_HEADERS.flatMap((name) => {
            const value = answer.headers.get(name);
            return value === null ? [] : [[name, value]];
          }),
        ),
        body: await answer.json(),
      };
    },
    [Symbol.asyncDispose]: () => owned.disposeAsync(),
  };
};
