import type { Browser, Locator, Page } from "@playwright/test";
import en from "../src/locales/en.json" with { type: "json" };
import { createSystemUnderTest as createHuddleSystem } from "./huddle.system.ts";
import { createSystemUnderTest as createReportSystem } from "./report.system.ts";
import { loadTheSeededHistory } from "./seed.ts";

type Fixtures = Readonly<{ page: Page; browser: Browser }>;

// The scenario is also the recorded demonstration: each step ends with its result on the screen.
const show = (locator: Locator) => locator.scrollIntoViewIfNeeded();

export const createSystemUnderTest = ({ page, browser }: Fixtures) => {
  const report = createReportSystem(page);
  const huddle = createHuddleSystem({ page, browser });
  const sentFromTheDevice = (title: string) =>
    page
      .getByRole("region", { name: en.report.queue.heading })
      .getByRole("listitem")
      .filter({ hasText: title });
  const newTicketsTitled = (title: string) =>
    huddle
      .huddle()
      .getByRole("region", { name: en.huddle.groups.new })
      .getByRole("listitem")
      .filter({ hasText: title });

  return {
    givenTheSeededHistory: loadTheSeededHistory,
    openTheAppAsAnOperator: report.openTheAppAsAnOperator,
    reportInADeadZoneThenReload: async (title: string) => {
      await report.startReport();
      await report.goOutOfNetwork();
      await report.finishReport(title);
      await report.sendAndSeeItWait();
      await report.reloadAndPickTheSameOperator();
      await show(sentFromTheDevice(title));
    },
    stateOfTheReportSent: report.stateOfTheReportSent,
    theNetworkReturns: async (title: string) => {
      await report.comeBackIntoNetwork();
      await report.waitUntilRecorded(title);
      await show(sentFromTheDevice(title));
    },
    handOverToTheTeamLead: async (title: string) => {
      await page.getByRole("button", { name: en.members.change }).click();
      await page
        .getByRole("region", { name: en.members.title })
        .getByRole("button", { name: en.members.roles.teamLead })
        .click();
      await page.getByRole("tab", { name: en.app.tabs.huddle }).click();
      await show(newTicketsTitled(title));
    },
    newTicketsTitled: (title: string) => newTicketsTitled(title).count(),
    takeOn: async (title: string) => {
      await huddle.takeOn(title);
      await show(huddle.ticketTitled(title));
    },
    refuteAVerificationDue: async () => {
      const title = await huddle.refuteAVerificationDue();
      await show(huddle.ticketTitled(title));
      return title;
    },
    notices: huddle.toasts,
    resolveOfferedOn: huddle.resolveOfferedOn,
    findAccessibilityViolations: huddle.findAccessibilityViolations,
  };
};
