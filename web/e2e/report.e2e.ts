import { expect, test } from "@playwright/test";
import en from "../src/locales/en.json" with { type: "json" };
import { TITLE_MAXIMUM_LENGTH } from "../src/report/report-draft.ts";
import { createSystemUnderTest, TITLE_TOO_LONG } from "./report.system.ts";

const aTitleNoOtherScenarioUses = () =>
  `Guard rail missing ${crypto.randomUUID().slice(0, 8)}`;

test("Given an operator, when they open the report form on their phone, then it is filled in with their own line, the only one of their branch", async ({
  page,
}) => {
  const system = createSystemUnderTest(page);

  const ownLine = await system.openTheAppAsAnOperator();

  expect(await system.lineChosen()).toBe(ownLine);
  expect(await system.linesToChoose()).toEqual([ownLine]);
  expect(await system.findAccessibilityViolations()).toEqual([]);
});

test("Given the team lead, when they open the report form, then they can choose another line of their zone", async ({
  page,
}) => {
  const system = createSystemUnderTest(page);
  await system.openTheAppAsTheTeamLead();
  const [, anotherLine = ""] = await system.linesToChoose();

  await system.chooseLine(anotherLine);

  expect(await system.lineChosen()).toBe(anotherLine);
  expect(await system.findAccessibilityViolations()).toEqual([]);
});

test("Given the team lead on the huddle tab, when they reach the tab bar and move to the next tab with the keyboard, then the report form is shown instead of the huddle, with no accessibility violation", async ({
  page,
}) => {
  const system = createSystemUnderTest(page);
  await system.openTheAppAsTheTeamLeadOnTheHuddleTab();

  await system.reachTheTabsAndMoveToTheNextWithTheKeyboard();

  await expect(system.tabSelected()).toHaveText(en.app.tabs.report);
  await expect(system.report()).toBeVisible();
  await expect(system.huddle()).toBeHidden();
  expect(await system.findAccessibilityViolations()).toEqual([]);
});

test("Given an operator, when they report a deviation with a double tap, then their team lead's next huddle shows one ticket, with no accessibility violation", async ({
  page,
}) => {
  const system = createSystemUnderTest(page);
  const title = aTitleNoOtherScenarioUses();
  await system.openTheAppAsAnOperator();
  await system.writeReport(title);

  await system.sendWithADoubleTap();

  expect(await system.findAccessibilityViolations()).toEqual([]);
  expect(await system.newTicketsOfTheHuddleTitled(title)).toBe(1);
});

test("Given an operator whose report was recorded but whose answer was lost, when the send queue sends it again, then their team lead's next huddle shows one ticket, with no accessibility violation", async ({
  page,
}) => {
  const system = createSystemUnderTest(page);
  const title = aTitleNoOtherScenarioUses();
  await system.openTheAppAsAnOperator();
  await system.writeReport(title);
  await system.givenTheAnswerToTheNextReportIsLost();

  await system.send();

  await system.waitUntilRecorded(title);
  expect(await system.findAccessibilityViolations()).toEqual([]);
  expect(await system.newTicketsOfTheHuddleTitled(title)).toBe(1);
});

test("Given an operator, when they send a report whose title is too long, then the form tells them, and sends nothing", async ({
  page,
}) => {
  const system = createSystemUnderTest(page);
  await system.openTheAppAsAnOperator();
  await system.writeReport("x".repeat(TITLE_MAXIMUM_LENGTH + 1));

  await system.send();

  await expect(system.problems()).toHaveText(TITLE_TOO_LONG);
  await expect(system.sending()).toBeEmpty();
  expect(await system.findAccessibilityViolations()).toEqual([]);
});

test("Given an operator who sent a report out of network and reloaded the page, when the network returns, then their team lead's next huddle shows one ticket, with no accessibility violation", async ({
  page,
}) => {
  const system = createSystemUnderTest(page);
  const title = aTitleNoOtherScenarioUses();
  await system.openTheAppAsAnOperator();
  await system.startReport();
  await system.goOutOfNetwork();
  await system.finishReport(title);
  await system.sendAndSeeItWait();
  await system.reloadAndPickTheSameOperator();
  expect(await system.stateOfTheReportSent(title)).toBe(
    en.report.queue.waiting,
  );
  expect(await system.findAccessibilityViolations()).toEqual([]);

  await system.comeBackIntoNetwork();

  await system.waitUntilRecorded(title);
  expect(await system.findAccessibilityViolations()).toEqual([]);
  expect(await system.newTicketsOfTheHuddleTitled(title)).toBe(1);
});
