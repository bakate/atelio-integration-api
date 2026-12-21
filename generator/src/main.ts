import { connect, databaseUrl } from "@atelio/api/database";
import { generateHistory } from "./generate-history.ts";
import { loadHistory } from "./load-history.ts";

const DEFAULT_SEED = "42";

const seed = Number(Deno.args[0] ?? DEFAULT_SEED);
if (!Number.isInteger(seed)) {
  console.error("Usage: deno task load [seed], where the seed is an integer.");
  Deno.exit(1);
}

const history = generateHistory(seed);
const { database, close } = connect(databaseUrl());
try {
  await loadHistory(database, history);
} finally {
  await close();
}
console.log(
  `Seed ${seed}: loaded ${history.nodes.length} nodes and ${history.tickets.length} tickets.`,
);
