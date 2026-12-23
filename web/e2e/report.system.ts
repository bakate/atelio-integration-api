import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import en from "../src/locales/en.json" with { type: "json" };
import { TITLE_MAXIMUM_LENGTH } from "../src/report/report-draft.ts";

// "{name}, {role} of {branch}": what follows the role, up to the branch.
const [, BEFORE_BRANCH = ""] = en.members.member
  .split("{role}")
  .map((part) => part.split("{branch}")[0]);
const [RECORDED_BEFORE = ""] = en.report.recorded.split("{title}");

export const TITLE_TOO_LONG = en.report.problems.titleTooLong.replace(
  "{titleMaximum}",
  String(TITLE_MAXIMUM_LENGTH),
);

export const createSystemUnderTest = (page: Page) => {
  const picker = page.getByRole("region", { name: en.members.title });
  const report = page.getByRole("region", { name: en.report.heading });
  const huddle = page.getByRole("region", { name: en.huddle.title });
  const line = report.getByLabel(en.report.line);

  const pick = async (role: string) => {
    const member = picker.getByRole("button", { name: role }).first();
    const description = (await member.textContent())?.trim() ?? "";
    await member.click();
    await line.waitFor();
    return description.split(`${role}${BEFORE_BRANCH}`)[1];
  };

  return {
    openTheAppAsAnOperator: async (): Promise<string | undefined> => {
      await page.goto("/");
      return pick(en.members.roles.operator);
    },
    openTheAppAsTheTeamLead: async (): Promise<void> => {
      await page.goto("/");
      await pick(en.members.roles.teamLead);
    },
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
    givenTheAnswerToTheNextReportIsLost: () =>
      page.route(
        "**/v2/tickets",
        async (route) => {
          await route.fetch();
          await route.abort();
        },
        { times: 1 },
      ),
    sendAndSeeItFail: async () => {
      await report.getByRole("button", { name: en.report.send }).click();
      await report.getByText(en.report.failed).waitFor();
    },
    sendAgain: async () => {
      await report.getByRole("button", { name: en.report.send }).click();
      await report.getByText(RECORDED_BEFORE).waitFor();
    },
    sendWithADoubleTap: async () => {
      await report.getByRole("button", { name: en.report.send }).dblclick();
      await report.getByText(RECORDED_BEFORE).waitFor();
    },
    send: () => report.getByRole("button", { name: en.report.send }).click(),
    problems: () => report.getByRole("alert"),
    sending: () => report.locator('[aria-live="polite"]'),
    newTicketsOfTheHuddleTitled: async (title: string) => {
      await picker
        .getByRole("button", { name: en.members.roles.teamLead })
        .click();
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
