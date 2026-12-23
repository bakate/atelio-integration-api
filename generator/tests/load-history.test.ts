import { assertEquals } from "@std/assert";
import { generateHistory } from "../src/generate-history.ts";
import { createSystemUnderTest } from "./load-history.system.ts";

const history = generateHistory(42);

Deno.test("Given a history, when it is loaded, then the database holds its nodes, tickets, tombstones, members and huddles", async () => {
  await using system = await createSystemUnderTest();

  await system.loadHistory(history);

  assertEquals(await system.readStoredHistory(), history);
});

Deno.test("Given a loaded history whose tickets changed, when it is loaded again, then the database holds the same rows as the first time", async () => {
  await using system = await createSystemUnderTest();
  await system.loadHistory(history);
  await system.closeThenDeleteEveryTicket();

  await system.loadHistory(history);

  assertEquals(await system.readStoredHistory(), history);
});

Deno.test("Given an API key scoped to a node of a history, when another history is loaded, then the key is gone", async () => {
  await using system = await createSystemUnderTest();
  await system.loadHistory(history);
  await system.issueKeyOnFirstNode();

  await system.loadHistory(generateHistory(7));

  assertEquals(await system.countKeys(), 0);
});
