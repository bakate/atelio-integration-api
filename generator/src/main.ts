import { connect } from "@atelio/api/database";
import { generateHistory } from "./generate-history.ts";
import { loadHistory } from "./load-history.ts";

const DEFAULT_DATABASE_URL = "postgres://atelio:atelio@localhost:5433/app";
const DEFAULT_SEED = "42";

const seed = Number(Deno.args[0] ?? DEFAULT_SEED);
if (!Number.isInteger(seed)) {
  console.error("Usage: deno task load [seed], where the seed is an integer.");
  Deno.exit(1);
}

const history = generateHistory(seed);
const { database, close } = connect(
  Deno.env.get("DATABASE_URL") ?? DEFAULT_DATABASE_URL,
);
try {
  await loadHistory(database, history);
} finally {
  await close();
}
console.log(
  `Seed ${seed}: loaded ${history.nodes.length} nodes and ${history.tickets.length} tickets.`,
);
