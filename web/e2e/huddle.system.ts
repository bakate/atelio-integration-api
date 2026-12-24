import AxeBuilder from "@axe-core/playwright";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { TOAST_HOTKEY } from "../src/design/toasts.ts";
import en from "../src/locales/en.json" with { type: "json" };
const GROUP_TITLES = {
  new: en.huddle.groups.new,
  stalled: en.huddle.groups.stalled,
  verification_due: en.huddle.groups.verificationDue,
  deleted: en.huddle.groups.deleted,
} as const;

type HuddleGroup = keyof typeof GROUP_TITLES;

export const noticeOf = (state: string) =>
  en.huddle.notices.applied.replace("{state}", state);

const HUDDLE_GROUPS = [
  "new",
  "stalled",
  "verification_due",
  "deleted",
] as const satisfies ReadonlyArray<HuddleGroup>;

const [ACTING_BEFORE] = en.members.acting.split("{member}");
const [LAST_HUDDLE_BEFORE] = en.huddle.lastHuddle.split("{when}");
const TOASTS_REGION = en.toasts.viewport.replace("{hotkey}", TOAST_HOTKEY);

// vue-i18n's plural forms: none | one | many.
const [, OTHERS_AFTER] = (en.huddle.others.split(" | ").at(-1) ?? "").split(
  "{count}",
);

// "{name}, {role} of {branch}": what comes between the name and the role.
const AFTER_NAME = en.members.member.slice(
  "{name}".length,
  en.members.member.indexOf("{role}"),
);
const nameOf = (label: string) => label.split(AFTER_NAME)[0]?.trim() ?? "";

type Fixtures = Readonly<{ page: Page; browser: Browser }>;

export const createSystemUnderTest = ({ page, browser }: Fixtures) => {
  let pickedTeamLead = "";
  const huddle = page.getByRole("region", { name: en.huddle.title });
  const lastHuddle = huddle.getByText(LAST_HUDDLE_BEFORE ?? "");
  const size = () => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("The page has no viewport to scroll.");
    return viewport;
  };
  const others = () => huddle.getByText(OTHERS_AFTER ?? "");
  const tiles = () => huddle.getByRole("group", { name: en.huddle.toReview });
  const group = (name: HuddleGroup) =>
    huddle.getByRole("region", { name: GROUP_TITLES[name] });
  const ticketTitled = (title: string) =>
    huddle.getByRole("listitem").filter({ hasText: title });

  // The first ticket of the group that offers the action; its title, to find it again.
  const act = async ({
    in: name,
    action,
  }: Readonly<{ in: HuddleGroup; action: string }>): Promise<string> => {
    const button = group(name).getByRole("button", { name: action }).first();
    const describedBy = await button.getAttribute("aria-describedby");
    const title = await page.locator(`[id="${describedBy}"]`).innerText();
    await button.click();
    return title;
  };

  return {
    openTheAppAsTheTeamLead: async () => {
      await page.goto("/");
      const teamLead = page
        .getByRole("region", { name: en.members.title })
        .getByRole("button", { name: en.members.roles.teamLead });
      pickedTeamLead = nameOf((await teamLead.textContent()) ?? "");
      await teamLead.click();
      await page.getByRole("tab", { name: en.app.tabs.huddle }).click();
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
    takeOnANewTicket: () =>
      act({ in: "new", action: en.huddle.actions.takeOn }),
    takeOn: (title: string) =>
      ticketTitled(title)
        .getByRole("button", { name: en.huddle.actions.takeOn })
        .click(),
    refuteAVerificationDue: () =>
      act({ in: "verification_due", action: en.huddle.actions.refuted }),
    toasts: () =>
      page.getByRole("region", { name: TOASTS_REGION, exact: true }),
    ticketTitled,
    resolveOfferedOn: (title: string) =>
      ticketTitled(title).getByRole("button", {
        name: en.huddle.actions.resolve,
      }),
    groupsWithoutTickets: async (): Promise<ReadonlyArray<HuddleGroup>> => {
      const counts = await Promise.all(
        HUDDLE_GROUPS.map((name) => group(name).getByRole("listitem").count()),
      );
      return HUDDLE_GROUPS.filter((_, index) => counts[index] === 0);
    },
    others,
    lastHuddle: () => lastHuddle.textContent(),
    pickedTeamLead: () => pickedTeamLead,
    onAnotherTablet: async () => {
      const tablet = await browser.newContext(test.info().project.use);
      return createSystemUnderTest({ page: await tablet.newPage(), browser });
    },
    endTheHuddle: async () => {
      await huddle.getByRole("button", { name: en.huddle.end }).click();
      await huddle
        .getByRole("region", { name: en.huddle.recap.title })
        .waitFor();
    },
    startTheNextHuddle: async (after: string) => {
      await huddle.getByRole("button", { name: en.huddle.recap.next }).click();
      await expect(lastHuddle).not.toHaveText(after);
    },
    goToGroupWithTheKeyboard: async (name: HuddleGroup) => {
      const tile = tiles().getByRole("button", {
        name: new RegExp(`^${GROUP_TITLES[name]}`),
      });
      for (let tab = 0; tab < 40; tab++) {
        await page.keyboard.press("Tab");
        if ((await tile.and(page.locator(":focus")).count()) > 0) break;
      }
      await page.keyboard.press("Enter");
    },
    onAScreenOf: (size: Readonly<{ width: number; height: number }>) =>
      page.setViewportSize(size),
    scrollAScreenDown: async () => {
      const { width, height } = size();
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.wheel(0, height);
      await page.waitForFunction(`window.scrollY >= ${height / 2}`);
    },
    tiles,
    endButton: () => huddle.getByRole("button", { name: en.huddle.end }),
    focusedGroup: (name: HuddleGroup) =>
      group(name).and(page.locator(":focus")),
    acting: () => page.getByText(ACTING_BEFORE ?? ""),
    findAccessibilityViolations: async () =>
      (await new AxeBuilder({ page }).analyze()).violations.map(
        ({ id, help }) => `${id}: ${help}`,
      ),
  };
};
