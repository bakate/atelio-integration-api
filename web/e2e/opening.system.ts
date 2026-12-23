import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { WAKING_UP_AFTER_SECONDS } from "../src/shop-floor/opening.ts";

const CALLS_TO_V2 = "**/v2/**";

export const createSystemUnderTest = (page: Page) => ({
  givenAnEntryPointStillWakingUp: () =>
    page.route(CALLS_TO_V2, async (route) => {
      await new Promise((resolve) =>
        setTimeout(resolve, (WAKING_UP_AFTER_SECONDS + 30) * 1000),
      );
      await route.continue();
    }),
  givenAnEntryPointThatCannotBeReached: () =>
    page.route(CALLS_TO_V2, (route) => route.abort()),
  openTheApp: () => page.goto("/"),
  status: () => page.getByRole("status"),
  findAccessibilityViolations: async () =>
    (await new AxeBuilder({ page }).analyze()).violations.map(
      ({ id, help }) => `${id}: ${help}`,
    ),
});
