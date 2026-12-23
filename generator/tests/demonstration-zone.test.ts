import { assertEquals } from "@std/assert";
import { createSystemUnderTest } from "./demonstration-zone.system.ts";

const SEED = 42;

const CALIBRATED_HUDDLE = {
  new: 4,
  stalled: 5,
  verificationDue: 3,
  deleted: 2,
  toReview: 14,
  others: 300,
};

Deno.test("Given the seed of the demonstration, when its zone's huddle is read on the history's today, then it has 14 tickets to review, in every group, among 300 others", async () => {
  await using system = await createSystemUnderTest();

  const huddle = await system.readDemonstrationHuddle({ seed: SEED });

  assertEquals(huddle, CALIBRATED_HUDDLE);
});

Deno.test("Given the seed of the demonstration placed on another day, when its zone's huddle is read at the start of that day, then it has as many tickets to review in each group, and as many others", async () => {
  await using system = await createSystemUnderTest();

  const huddle = await system.readDemonstrationHuddle({
    seed: SEED,
    today: "2027-03-01",
  });

  assertEquals(huddle, CALIBRATED_HUDDLE);
});
