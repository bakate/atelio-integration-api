import { expect, test } from "@playwright/test";
import { createSystemUnderTest } from "./huddle.system.ts";

test("Given the demonstration zone's last huddle yesterday, when its team lead opens the app on a tablet, then the huddle shows each group to review and counts the other tickets, with no accessibility violation", async ({
  page,
}) => {
  const system = createSystemUnderTest(page);

  await system.openTheAppAsTheTeamLead();

  expect(await system.groupsWithoutTickets()).toEqual([]);
  await expect(system.others()).toBeVisible();
  expect(await system.findAccessibilityViolations()).toEqual([]);
});

test("Given the team lead's huddle, when they reach a group with the keyboard, then the group takes the focus", async ({
  page,
}) => {
  const system = createSystemUnderTest(page);
  await system.openTheAppAsTheTeamLead();

  await system.goToGroupWithTheKeyboard("stalled");

  await expect(system.focusedGroup("stalled")).toBeVisible();
});

test("Given an operator, when they open the app, then it shows no huddle", async ({
  page,
}) => {
  const system = createSystemUnderTest(page);

  await system.openTheAppAsAnOperator();

  await expect(system.acting()).toBeVisible();
  await expect(system.huddle()).toHaveCount(0);
});
