import { expect, test } from "@playwright/test";
import en from "../src/locales/en.json" with { type: "json" };
import { createSystemUnderTest } from "./demonstration.system.ts";
import { noticeOf } from "./huddle.system.ts";

// Fixed, as the seed is: the same run records the same demonstration. Both journeys play in a row:
// the scenario is the README's recording (#34).
const TITLE = "Forklift too close to the walkway";

test("Given the demonstration's seed, when an operator reports a deviation in a dead zone and reloads, the network returns, and their team lead takes it on and refutes a due verification, then the report is one new ticket taken on, and the refuted one is taken on again, with no accessibility violation", async ({
  page,
  browser,
}) => {
  const system = createSystemUnderTest({ page, browser });
  system.givenTheSeededHistory();
  await system.openTheAppAsAnOperator();
  await system.reportInADeadZoneThenReload(TITLE);
  expect(await system.stateOfTheReportSent(TITLE)).toBe(
    en.report.queue.waiting,
  );
  await system.theNetworkReturns(TITLE);
  expect(await system.findAccessibilityViolations()).toEqual([]);
  await system.handOverToTheTeamLead(TITLE);
  expect(await system.newTicketsTitled(TITLE)).toBe(1);

  await system.takeOn(TITLE);
  const refuted = await system.refuteAVerificationDue();

  await expect(system.notices()).toContainText(
    noticeOf(en.huddle.statesInSentence.takenOn),
  );
  for (const title of [TITLE, refuted]) {
    await expect(system.resolveOfferedOn(title)).toBeVisible();
  }
  expect(await system.findAccessibilityViolations()).toEqual([]);
});
