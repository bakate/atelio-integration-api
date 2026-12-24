import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import en from "../src/locales/en.json" with { type: "json" };

const [ACTING_BEFORE, ACTING_AFTER] = en.members.acting.split("{member}");

export const actingAs = (member: string): string =>
  `${ACTING_BEFORE}${member}${ACTING_AFTER}`;

export const createSystemUnderTest = (page: Page) => {
  const members = page
    .getByRole("region", { name: en.members.title })
    .getByRole("listitem")
    .getByRole("button");

  const change = page.getByRole("button", { name: en.members.change });

  const namesOf = async (buttons: typeof members) =>
    (await buttons.allTextContents()).map((name) => name.trim());

  const changeMember = async () => {
    await change.click();
    await members.first().waitFor();
  };

  const listTheMembers = async () => {
    if (await change.isVisible()) await changeMember();
  };

  return {
    givenMembersThatCannotBeListed: () =>
      page.route("**/v2/members", (route) => route.abort()),
    givenDemoSessionsThatCannotBeOpened: () =>
      page.route("**/v2/demo-sessions", (route) => route.abort()),
    openTheApp: () => page.goto("/"),
    pick: async (index: number): Promise<string> => {
      await listTheMembers();
      const member = members.nth(index);
      const name = (await member.textContent())?.trim();
      if (!name) throw new Error(`No member to pick at ${index}.`);
      await member.click();
      await expect(
        change.or(page.getByText(en.members.pickingFailed)),
      ).toBeVisible();
      return name;
    },
    change: changeMember,
    membersListed: () => members.count(),
    pickedMembers: async () => {
      await listTheMembers();
      return namesOf(members.and(page.locator('[aria-pressed="true"]')));
    },
    acting: () => page.getByText(ACTING_BEFORE ?? ""),
    notice: () => page.getByText(en.members.synthetic),
    message: (text: string) => page.getByText(text),
    listAgainButton: () => page.getByRole("button", { name: en.members.retry }),
    findAccessibilityViolations: async () =>
      (await new AxeBuilder({ page }).analyze()).violations.map(
        ({ id, help }) => `${id}: ${help}`,
      ),
  };
};
