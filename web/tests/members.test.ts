import { expect, test } from "vitest";
import { createSystemUnderTest } from "./members.system.ts";

test("Given a team lead whose session is slow to open, when a visitor picks them then an operator, then the visitor acts as the operator, whichever session answers last", async () => {
  using system = createSystemUnderTest();
  system.givenOpeningASessionTakes("team lead", 2);
  await system.givenTheAppOpened();

  await system.pickOneThenTheOther("team lead", "operator");

  expect(system.header()).toContain(system.nameOf("operator"));
  expect(system.header()).not.toContain(system.nameOf("team lead"));
});

test("Given the demonstration zone, when a visitor picks its team lead, then the screen starts with a header that says who they act as, and no longer lists the members", async () => {
  using system = createSystemUnderTest();
  await system.givenTheAppOpened();

  await system.pick("team lead");

  expect(system.header()).toContain(system.actingAs("team lead"));
  expect(system.membersListed()).toEqual([]);
});

test("Given a visitor acting as the team lead, when they choose Change, then the members are listed again, with the notice that the data is synthetic", async () => {
  using system = createSystemUnderTest();
  await system.givenTheAppOpened();
  await system.pick("team lead");

  await system.change();

  expect(system.membersListed()).toHaveLength(2);
  expect(system.screen()).toContain(system.synthetic());
});

test("Given a visitor who chose Change, when they pick an operator, then the screen starts with a header that says they act as the operator, and no longer lists the members", async () => {
  using system = createSystemUnderTest();
  await system.givenTheAppOpened();
  await system.pick("team lead");
  await system.change();

  await system.pick("operator");

  expect(system.header()).toContain(system.actingAs("operator"));
  expect(system.membersListed()).toEqual([]);
});

test("Given v2 that has not listed the members yet, when a visitor opens the app, then the members show as skeletons and the listing is still announced in words", async () => {
  using system = createSystemUnderTest();
  system.givenV2HasNotListedTheMembersYet();

  await system.givenTheAppOpened();

  expect(system.skeletonMembers()).toBeGreaterThan(0);
  expect(system.loadingAnnounced()).toBe(system.listingMembers());
});
