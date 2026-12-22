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
