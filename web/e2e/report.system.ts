import AxeBuilder from "@axe-core/playwright";
import type { Page, Route } from "@playwright/test";
import { TOAST_HOTKEY } from "../src/design/toasts.ts";
import en from "../src/locales/en.json" with { type: "json" };
import { TITLE_MAXIMUM_LENGTH } from "../src/report/report-draft.ts";

// "{name}, {role} of {branch}": what follows the role, up to the branch.
const [, BEFORE_BRANCH = ""] = en.members.member
  .split("{role}")
  .map((part) => part.split("{branch}")[0]);
const [RECORDED_BEFORE = ""] = en.report.recorded.split("{title}");
const [WAITING_BEFORE = ""] = en.report.waiting.split("{title}");
const TOASTS_REGION = en.toasts.viewport.replace("{hotkey}", TOAST_HOTKEY);
const REPLAYED_WITHIN_MILLISECONDS = 15_000;
const REPORTS = "**/v2/tickets";
const failTheReport = (route: Route) => route.abort("internetdisconnected");

export const TITLE_TOO_LONG = en.report.problems.titleTooLong.replace(
  "{titleMaximum}",
  String(TITLE_MAXIMUM_LENGTH),
);

export const createSystemUnderTest = (page: Page) => {
  const picker = page.getByRole("region", { name: en.members.title });
  const report = page.getByRole("region", { name: en.report.heading });
  const huddle = page.getByRole("region", { name: en.huddle.title });
  const toasts = page.getByRole("region", { name: TOASTS_REGION, exact: true });
  const line = report.getByLabel(en.report.line);
  const sentFromTheDevice = report.getByRole("region", {
    name: en.report.queue.heading,
  });
  const queued = (title: string) =>
    sentFromTheDevice.getByRole("listitem").filter({ hasText: title });

  const tab = (name: string) => page.getByRole("tab", { name });

  const pick = async (role: string) => {
    const member = picker.getByRole("button", { name: role }).first();
    const description = (await member.textContent())?.trim() ?? "";
    await member.click();
    return description.split(`${role}${BEFORE_BRANCH}`)[1];
  };

  const pickTheOperator = async () => {
    const ownLine = await pick(en.members.roles.operator);
    await line.waitFor();
    return ownLine;
  };

  return {
    openTheAppAsAnOperator: async (): Promise<string | undefined> => {
      await page.goto("/");
      return pickTheOperator();
    },
    openTheAppAsTheTeamLead: async (): Promise<void> => {
      await page.goto("/");
      await pick(en.members.roles.teamLead);
      await tab(en.app.tabs.report).click();
      await line.waitFor();
    },
    openTheAppAsTheTeamLeadOnTheHuddleTab: async (): Promise<void> => {
      await page.goto("/");
      await pick(en.members.roles.teamLead);
      await huddle.waitFor();
    },
    reachTheTabsAndMoveToTheNextWithTheKeyboard: async () => {
      const huddleTab = tab(en.app.tabs.huddle).and(page.locator(":focus"));
      for (let press = 0; press < 20; press++) {
        await page.keyboard.press("Tab");
        if ((await huddleTab.count()) > 0) break;
      }
      await page.keyboard.press("ArrowRight");
    },
    tabSelected: () => page.getByRole("tab", { selected: true }),
    report: () => report,
    huddle: () => huddle,
    lineChosen: async () =>
      (await line.locator("option:checked").textContent())?.trim(),
    linesToChoose: async () =>
      (await line.locator("option").allTextContents()).map((name) =>
        name.trim(),
      ),
    chooseLine: (name: string) => line.selectOption({ label: name }),
    writeReport: async (title: string) => {
      await report.getByRole("radio", { name: en.categories.safety }).check();
      await report.getByLabel(en.report.titleLabel).fill(title);
    },
    startReport: () =>
      report.getByRole("radio", { name: en.categories.safety }).check(),
    finishReport: (title: string) =>
      report.getByLabel(en.report.titleLabel).fill(title),
    // Without a service worker, out of scope, the app cannot load without network: going out of
    // network cuts what reports need, v2's tickets.
    goOutOfNetwork: () => page.route(REPORTS, failTheReport),
    comeBackIntoNetwork: () => page.unroute(REPORTS, failTheReport),
    sendAndSeeItWait: async () => {
      await report.getByRole("button", { name: en.report.send }).click();
      await toasts.getByText(WAITING_BEFORE).waitFor();
    },
    reloadAndPickTheSameOperator: async () => {
      await page.reload();
      await pickTheOperator();
    },
    stateOfTheReportSent: async (title: string) =>
      (await queued(title).textContent())?.replace(title, "").trim(),
    waitUntilRecorded: (title: string) =>
      queued(title)
        .filter({ hasText: en.report.queue.recorded })
        .waitFor({ timeout: REPLAYED_WITHIN_MILLISECONDS }),
    givenTheAnswerToTheNextReportIsLost: () =>
      page.route(
        REPORTS,
        async (route) => {
          await route.fetch();
          await route.abort();
        },
        { times: 1 },
      ),
    send: () => report.getByRole("button", { name: en.report.send }).click(),
    sendAndSeeItRecorded: async () => {
      await report.getByRole("button", { name: en.report.send }).click();
      await toasts.getByText(RECORDED_BEFORE).waitFor();
    },
    sendWithADoubleTap: async () => {
      await report.getByRole("button", { name: en.report.send }).dblclick();
      await toasts.getByText(RECORDED_BEFORE).waitFor();
    },
    problems: () => report.getByRole("alert"),
    sending: () => report.locator('[aria-live="polite"]'),
    newTicketsOfTheHuddleTitled: async (title: string) => {
      await page.getByRole("button", { name: en.members.change }).click();
      await picker
        .getByRole("button", { name: en.members.roles.teamLead })
        .click();
      await tab(en.app.tabs.huddle).click();
      const newGroup = huddle.getByRole("region", {
        name: en.huddle.groups.new,
      });
      await newGroup.getByRole("listitem").first().waitFor();
      return newGroup.getByRole("listitem").filter({ hasText: title }).count();
    },
    findAccessibilityViolations: async () =>
      (await new AxeBuilder({ page }).analyze()).violations.map(
        ({ id, help }) => `${id}: ${help}`,
      ),
  };
};
