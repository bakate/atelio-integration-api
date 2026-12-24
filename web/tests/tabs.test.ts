import { expect, test } from "vitest";
import { createSystemUnderTest } from "./tabs.system.ts";

test("Given a team lead, when they open the app, then a tab bar offers the huddle then the report, with the huddle selected and shown", async () => {
  using system = createSystemUnderTest();

  await system.givenTheTeamLeadActing();

  expect(system.tabsOffered()).toEqual([
    system.tabName("huddle"),
    system.tabName("report"),
  ]);
  expect(system.tabSelected()).toEqual([system.tabName("huddle")]);
  expect(system.screensShown()).toEqual([system.huddleTitle]);
});

test("Given a team lead granted a permission the app does not know yet, when they open the app, then they still get the huddle and the report tabs", async () => {
  using system = createSystemUnderTest();

  await system.givenATeamLeadGrantedAPermissionTheAppDoesNotKnow();

  expect(system.tabsOffered()).toEqual([
    system.tabName("huddle"),
    system.tabName("report"),
  ]);
});

test("Given an operator, when they open the app, then it shows the report form alone, with no tab bar", async () => {
  using system = createSystemUnderTest();

  await system.givenTheOperatorActing();

  expect(system.tabsOffered()).toEqual([]);
  expect(system.screensShown()).toEqual([system.reportHeading]);
});

test("Given a team lead on the huddle tab, when they choose the report tab, then the report form is shown instead of the huddle", async () => {
  using system = createSystemUnderTest();
  await system.givenTheTeamLeadActing();

  await system.chooseTab("report");

  expect(system.tabSelected()).toEqual([system.tabName("report")]);
  expect(system.screensShown()).toEqual([system.reportHeading]);
});

test("Given a team lead with a draft in the report tab, when they visit the huddle tab and come back, then the draft is found unchanged", async () => {
  using system = createSystemUnderTest();
  await system.givenTheTeamLeadActing();
  await system.chooseTab("report");
  await system.givenADraftTitled("Guard rail missing");
  await system.chooseTab("huddle");

  await system.chooseTab("report");

  expect(system.titleTyped()).toBe("Guard rail missing");
});
