import type { Database } from "@atelio/api/database";
import {
  apiKey,
  huddle,
  member,
  node,
  reportIdempotencyKey,
  ticket,
} from "@atelio/api/schema";
import { sql } from "drizzle-orm";
import { generateHistory, type History } from "./generate-history.ts";
import { placeHistoryOn } from "./place-history.ts";

// PostgreSQL accepts at most 65,535 parameters per query.
const ROWS_PER_INSERT = 1000;

const inBatches = <Row>(rows: ReadonlyArray<Row>): ReadonlyArray<Array<Row>> =>
  Array.from(
    { length: Math.ceil(rows.length / ROWS_PER_INSERT) },
    (_, batch) =>
      rows.slice(batch * ROWS_PER_INSERT, (batch + 1) * ROWS_PER_INSERT),
  );

// Removes every API key too: in another history, the node a key is scoped to can be another place.
export const loadHistory = (
  database: Database,
  { nodes, tickets, members, huddles }: History,
): Promise<void> =>
  database.transaction(async (transaction) => {
    // Django defers foreign keys to the commit, and TRUNCATE refuses to run while a check waits.
    await transaction.execute(sql`SET CONSTRAINTS ALL IMMEDIATE`);
    // TRUNCATE, because a DELETE would leave tombstones. No CASCADE: it would silently empty any
    // other table that comes to reference these.
    await transaction.execute(
      sql`TRUNCATE ${apiKey}, ${huddle}, ${member}, ${reportIdempotencyKey}, ${ticket}, ${node}`,
    );

    for (const batch of inBatches(nodes)) {
      await transaction.insert(node).values(batch);
    }
    for (const batch of inBatches(members)) {
      await transaction.insert(member).values(batch);
    }
    for (const batch of inBatches(tickets)) {
      await transaction.insert(ticket).values(batch);
    }
    for (const batch of inBatches(huddles)) {
      await transaction.insert(huddle).values(batch);
    }

    // The ids are the history's own: the next one PostgreSQL gives must come after them.
    await transaction.execute(sql`
      SELECT setval(pg_get_serial_sequence('node', 'id'), (SELECT max(id) FROM ${node})),
             setval(pg_get_serial_sequence('ticket', 'id'), (SELECT max(id) FROM ${ticket})),
             setval(pg_get_serial_sequence('member', 'id'), (SELECT max(id) FROM ${member})),
             setval(pg_get_serial_sequence('huddle', 'id'), (SELECT max(id) FROM ${huddle}))
    `);
  });

export const DEMONSTRATION_SEED = 42;

/** Loads the history of the seed placed on today, as the demonstration shows it. */
export const loadDemonstration = async (
  database: Database,
  { seed, today }: Readonly<{ seed: number; today: Temporal.PlainDate }>,
): Promise<History> => {
  const history = placeHistoryOn(generateHistory(seed), today);
  await loadHistory(database, history);
  return history;
};
