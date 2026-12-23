import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import en from "../src/locales/en.json" with { type: "json" };
const GROUP_TITLES = {
  new: en.huddle.groups.new,
  stalled: en.huddle.groups.stalled,
  verification_due: en.huddle.groups.verificationDue,
  deleted: en.huddle.groups.deleted,
} as const;

type HuddleGroup = keyof typeof GROUP_TITLES;

const HUDDLE_GROUPS = [
  "new",
  "stalled",
  "verification_due",
  "deleted",
] as const satisfies ReadonlyArray<HuddleGroup>;

const [ACTING_BEFORE] = en.members.acting.split("{member}");

// vue-i18n's plural forms: none | one | many.
const [, OTHERS_AFTER] = (en.huddle.others.split(" | ").at(-1) ?? "").split(
  "{count}",
);

export const createSystemUnderTest = (page: Page) => {
  const huddle = page.getByRole("region", { name: en.huddle.title });
  const group = (name: HuddleGroup) =>
    huddle.getByRole("region", { name: GROUP_TITLES[name] });

  return {
    openTheAppAsTheTeamLead: async () => {
      await page.goto("/");
      await page
        .getByRole("region", { name: en.members.title })
        .getByRole("button", { name: en.members.roles.teamLead })
        .click();
      await huddle.getByRole("listitem").first().waitFor();
    },
    openTheAppAsAnOperator: async () => {
      await page.goto("/");
      await page
        .getByRole("region", { name: en.members.title })
        .getByRole("button", { name: en.members.roles.operator })
        .first()
        .click();
    },
    huddle: () => huddle,
    groupsWithoutTickets: async (): Promise<ReadonlyArray<HuddleGroup>> => {
      const counts = await Promise.all(
        HUDDLE_GROUPS.map((name) => group(name).getByRole("listitem").count()),
      );
      return HUDDLE_GROUPS.filter((_, index) => counts[index] === 0);
    },
    others: () => huddle.getByText(OTHERS_AFTER ?? ""),
    goToGroupWithTheKeyboard: async (name: HuddleGroup) => {
      const link = huddle.getByRole("link", {
        name: new RegExp(`^${GROUP_TITLES[name]}`),
      });
      for (let tab = 0; tab < 40; tab++) {
        await page.keyboard.press("Tab");
        if ((await link.and(page.locator(":focus")).count()) > 0) break;
      }
      await page.keyboard.press("Enter");
    },
    focusedGroup: (name: HuddleGroup) =>
      group(name).and(page.locator(":focus")),
    acting: () => page.getByText(ACTING_BEFORE ?? ""),
    findAccessibilityViolations: async () =>
      (await new AxeBuilder({ page }).analyze()).violations.map(
        ({ id, help }) => `${id}: ${help}`,
      ),
  };
};
