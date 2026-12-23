import { connectNamingTarget } from "@atelio/api/database";
import { loadHistory } from "./load-history.ts";

const { database, close } = connectNamingTarget();
try {
  await loadHistory(database, {
    nodes: [],
    tickets: [],
    members: [],
    huddles: [],
  });
} finally {
  await close();
}
console.log(
  "Emptied the site hierarchy, its tickets, members, huddles and API keys.",
);
