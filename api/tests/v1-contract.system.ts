import { sql } from "drizzle-orm";
import contract from "../../legacy/tests/contract/v1-tickets.json" with {
  type: "json",
};
import type { Database } from "../src/database.ts";
import { startEntryPoint } from "./legacy-v1.ts";

const COMPARED_HEADERS = ["Content-Type", "WWW-Authenticate"];

type RecordedRequest = Readonly<{
  method: string;
  path: string;
  headers: Readonly<{ Authorization?: string }>;
}>;

export const recordedExchanges = contract.exchanges;

// Only the recorded columns, so that a column added since takes its default.
const insertRecorded = (
  database: Database,
  { table, rows }: Readonly<
    { table: string; rows: ReadonlyArray<Record<string, unknown>> }
  >,
) => {
  const columns = sql.join(
    Object.keys(rows[0] ?? {}).map((column) => sql.identifier(column)),
    sql`, `,
  );
  return database.execute(
    sql`INSERT INTO ${sql.identifier(table)} (${columns}) SELECT ${columns}
      FROM json_populate_recordset(NULL::${sql.identifier(table)}, ${
      JSON.stringify(rows)
    }::json)`,
  );
};

const insertRecordedRows = async (database: Database): Promise<void> => {
  const { nodes, tickets } = contract.given;
  await insertRecorded(database, { table: "node", rows: nodes });
  await insertRecorded(database, { table: "ticket", rows: tickets });
};

export const createSystemUnderTest = async () => {
  const entryPoint = await startEntryPoint({
    organisationTokens: contract.given.organisation_tokens,
  });
  try {
    await insertRecordedRows(entryPoint.database);
  } catch (error) {
    await entryPoint[Symbol.asyncDispose]();
    throw error;
  }

  return {
    replay: async ({ method, path, headers }: RecordedRequest) => {
      const answer = await fetch(`${entryPoint.url}${path}`, {
        method,
        headers: { ...headers },
      });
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
    [Symbol.asyncDispose]: () => entryPoint[Symbol.asyncDispose](),
  };
};
