import { assertEquals } from "@std/assert";
import { createSystemUnderTest } from "./commands-in-sync.system.ts";

Deno.test("Given a v2 sync that ended, when the team lead takes a ticket on, then the next v2 sync returns that ticket only, taken on", async () => {
  await using system = await createSystemUnderTest();
  const cursor = await system.givenAV2SyncThatEnded();
  const { id } = await system.teamLeadTakesATicketOn();

  const changes = await system.nextV2Sync(cursor);

  assertEquals(changes.map(({ id, state }) => ({ id, state })), [
    { id, state: "taken_on" },
  ]);
});

Deno.test("Given a v1 client, when the team lead takes a ticket on through v2, then its next v1 sync finds it first, taken on", async () => {
  await using system = await createSystemUnderTest();

  const { id } = await system.teamLeadTakesATicketOn();
  const [latest] = await system.firstPageOfAV1Sync();

  assertEquals(latest.id, id);
  assertEquals(latest.state, "taken_on");
});
