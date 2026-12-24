import { expect, test } from "@playwright/test";
import en from "../src/locales/en.json" with { type: "json" };
import { actingAs, createSystemUnderTest } from "./members.system.ts";

const TEAM_LEAD = 0;
const AN_OPERATOR = 1;

test("Given the demonstration zone, when a visitor picks its team lead, then the screen starts with the member they act as instead of the list, with no accessibility violation", async ({
  page,
}) => {
  const system = createSystemUnderTest(page);
  await system.openTheApp();

  const teamLead = await system.pick(TEAM_LEAD);

  await expect(system.acting()).toHaveText(actingAs(teamLead));
  expect(await system.membersListed()).toBe(0);
  expect(teamLead).toContain(en.members.roles.teamLead);
  expect(await system.findAccessibilityViolations()).toEqual([]);
});

test("Given a visitor acting as the team lead, when they choose Change, then the app lists the members again and says the data is synthetic, with no accessibility violation", async ({
  page,
}) => {
  const system = createSystemUnderTest(page);
  await system.openTheApp();
  await system.pick(TEAM_LEAD);

  await system.change();

  await expect(system.notice()).toBeVisible();
  expect(await system.membersListed()).toBeGreaterThan(1);
  expect(await system.findAccessibilityViolations()).toEqual([]);
});

test("Given a visitor acting as the team lead, when they pick an operator, then the operator's session replaces it, with no accessibility violation", async ({
  page,
}) => {
  const system = createSystemUnderTest(page);
  await system.openTheApp();
  await system.pick(TEAM_LEAD);

  const operator = await system.pick(AN_OPERATOR);

  await expect(system.acting()).toHaveText(actingAs(operator));
  expect(operator).toContain(en.members.roles.operator);
  expect(await system.pickedMembers()).toEqual([operator]);
  expect(await system.findAccessibilityViolations()).toEqual([]);
});

test("Given members that cannot be listed, when a visitor opens the app, then it says so and offers to list them again, with no accessibility violation", async ({
  page,
}) => {
  const system = createSystemUnderTest(page);
  await system.givenMembersThatCannotBeListed();

  await system.openTheApp();

  await expect(system.message(en.members.listingFailed)).toBeVisible();
  await expect(system.listAgainButton()).toBeVisible();
  expect(await system.findAccessibilityViolations()).toEqual([]);
});

test("Given demo sessions that cannot be opened, when a visitor picks a member, then the app says the member could not be picked and acts as nobody, with no accessibility violation", async ({
  page,
}) => {
  const system = createSystemUnderTest(page);
  await system.givenDemoSessionsThatCannotBeOpened();
  await system.openTheApp();

  await system.pick(TEAM_LEAD);

  await expect(system.message(en.members.pickingFailed)).toBeVisible();
  await expect(system.acting()).toHaveCount(0);
  expect(await system.pickedMembers()).toEqual([]);
  expect(await system.findAccessibilityViolations()).toEqual([]);
});
