import { assert, assertEquals } from "@std/assert";
import { createSystemUnderTest } from "./demo-sync.system.ts";

const SEED = 42;

Deno.test("Given a seeded history and a concurrent writer, when demo-sync runs through the entry point, then the v1 sync has lost, duplicated and ghost tickets, and the v2 sync none", async () => {
  await using system = await createSystemUnderTest();

  const { v1, v2 } = await system.runDemoSync(SEED);

  assert(v1.lost > 0, `v1 lost ${v1.lost} tickets`);
  assert(v1.duplicated > 0, `v1 duplicated ${v1.duplicated} tickets`);
  assert(v1.ghost > 0, `v1 left ${v1.ghost} ghost tickets`);
  assertEquals(
    { lost: v2.lost, duplicated: v2.duplicated, ghost: v2.ghost },
    { lost: 0, duplicated: 0, ghost: 0 },
  );
});

Deno.test("Given a seed, when demo-sync runs twice with it, then it reports the same counts", async () => {
  await using system = await createSystemUnderTest();
  const first = await system.runDemoSync(SEED);

  const second = await system.runDemoSync(SEED);

  assertEquals(second, first);
});

Deno.test("Given a seed, when demo-sync has run, then the database holds the seeded history again, placed on today, without the writer's changes or an API key", async () => {
  await using system = await createSystemUnderTest();

  await system.runDemoSync(SEED);

  assertEquals(
    {
      changedTickets: await system.countTicketsChangedSinceTheSeed(SEED),
      apiKeys: await system.countApiKeys(),
    },
    { changedTickets: 0, apiKeys: 0 },
  );
});
