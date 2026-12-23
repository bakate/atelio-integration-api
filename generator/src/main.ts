import { connectNamingTarget } from "@atelio/api/database";
import { DEMONSTRATION_SEED, loadDemonstration } from "./load-history.ts";

const seed = Number(Deno.args[0] ?? DEMONSTRATION_SEED);
if (!Number.isInteger(seed)) {
  console.error("Usage: deno task load [seed], where the seed is an integer.");
  Deno.exit(1);
}

const today = Temporal.Now.plainDateISO("UTC");
const { database, close } = connectNamingTarget();
const history = await loadDemonstration(database, { seed, today })
  .finally(close);
console.log(
  `Seed ${seed}: loaded ${history.nodes.length} nodes, ${history.tickets.length} tickets, ${history.members.length} members and ${history.huddles.length} huddles, placed on ${today}.`,
);
