import { connectNamingTarget } from "@atelio/api/database";
import {
  PRODUCTION_API_KEYS,
  resetDemonstration,
} from "./reset-demonstration.ts";

const today = Temporal.Now.plainDateISO("UTC");
const { database, close } = connectNamingTarget();
await resetDemonstration(database, {
  today,
  readSecret: (name) => Deno.env.get(name),
}).finally(close);
console.log(
  `Reset the demonstration to its seed, placed on ${today}, and issued again the keys of ${
    PRODUCTION_API_KEYS.map(({ integrationClient }) => integrationClient).join(
      ", ",
    )
  }.`,
);
