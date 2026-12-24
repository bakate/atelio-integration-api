import { expect, test } from "@playwright/test";
import en from "../src/locales/en.json" with { type: "json" };
import { createSystemUnderTest } from "./huddle.system.ts";

const noticeOf = (state: string) =>
  en.huddle.notices.applied.replace("{state}", state);

// First of the file: they act on the new tickets, which ending the huddle below leaves behind.
test("Given the team lead's huddle, when they take a new ticket on, then it shows as taken on and offers to resolve it, with no accessibility violation", async ({
  page,
  browser,
}) => {
  const system = createSystemUnderTest({ page, browser });
  await system.openTheAppAsTheTeamLead();

  const title = await system.takeOnANewTicket();

  await expect(system.toasts()).toContainText(
    noticeOf(en.huddle.statesInSentence.takenOn),
  );
  await expect(system.resolveOfferedOn(title)).toBeVisible();
  expect(await system.findAccessibilityViolations()).toEqual([]);
});

test("Given the team lead's huddle, when they refute a due verification, then the ticket shows as taken on again and offers to resolve it", async ({
  page,
  browser,
}) => {
  const system = createSystemUnderTest({ page, browser });
  await system.openTheAppAsTheTeamLead();

  const title = await system.refuteAVerificationDue();

  await expect(system.toasts()).toContainText(
    noticeOf(en.huddle.statesInSentence.takenOn),
  );
  await expect(system.resolveOfferedOn(title)).toBeVisible();
});

const SCREENS = [
  { screen: "a phone", size: { width: 360, height: 780 } },
  { screen: "a tablet", size: { width: 768, height: 1024 } },
] as const;

for (const { screen, size } of SCREENS) {
  test(`Given the team lead's huddle on ${screen}, when they scroll a screen down, then the summary tiles and End the huddle stay on screen`, async ({
    page,
    browser,
  }) => {
    const system = createSystemUnderTest({ page, browser });
    await system.onAScreenOf(size);
    await system.openTheAppAsTheTeamLead();

    await system.scrollAScreenDown();

    await expect(system.tiles()).toBeInViewport();
    await expect(system.endButton()).toBeInViewport();
  });
}

test("Given the demonstration zone's last huddle yesterday, when its team lead opens it on a tablet and ends it, then the next huddle, on another tablet, starts where it stopped: only the stalled tickets and the verifications due, ended by that team lead, with no accessibility violation", async ({
  page,
  browser,
}) => {
  const system = createSystemUnderTest({ page, browser });
  await system.openTheAppAsTheTeamLead();
  expect(await system.groupsWithoutTickets()).toEqual([]);
  await expect(system.others()).toBeVisible();
  expect(await system.findAccessibilityViolations()).toEqual([]);
  const yesterday = await system.lastHuddle();

  await system.endTheHuddle();

  expect(await system.findAccessibilityViolations()).toEqual([]);
  await system.startTheNextHuddle(yesterday ?? "");
  const anotherTablet = await system.onAnotherTablet();
  await anotherTablet.openTheAppAsTheTeamLead();
  expect(await anotherTablet.groupsWithoutTickets()).toEqual([
    "new",
    "deleted",
  ]);
  expect(await anotherTablet.lastHuddle()).not.toEqual(yesterday);
  expect(await anotherTablet.lastHuddle()).toContain(system.pickedTeamLead());
  expect(await anotherTablet.findAccessibilityViolations()).toEqual([]);
});

test("Given the team lead's huddle, when they reach a group with the keyboard, then the group takes the focus", async ({
  page,
  browser,
}) => {
  const system = createSystemUnderTest({ page, browser });
  await system.openTheAppAsTheTeamLead();

  await system.goToGroupWithTheKeyboard("stalled");

  await expect(system.focusedGroup("stalled")).toBeVisible();
});

test("Given an operator, when they open the app, then it shows no huddle", async ({
  page,
  browser,
}) => {
  const system = createSystemUnderTest({ page, browser });

  await system.openTheAppAsAnOperator();

  await expect(system.acting()).toBeVisible();
  await expect(system.huddle()).toHaveCount(0);
});
