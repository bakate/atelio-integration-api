import { expect, test } from "@playwright/test";
import en from "../src/locales/en.json" with { type: "json" };
import { createSystemUnderTest } from "./opening.system.ts";

test("Given the entry point, when a visitor opens the app, then the network indicator says online, with no accessibility violation", async ({
  page,
}) => {
  const system = createSystemUnderTest(page);

  await system.openTheApp();

  await expect(system.status()).toHaveText(en.network.online);
  expect(await system.findAccessibilityViolations()).toEqual([]);
});

test("Given an entry point still waking up, when a visitor opens the app, then it says the shop floor is waking up, with no accessibility violation", async ({
  page,
}) => {
  const system = createSystemUnderTest(page);
  await system.givenAnEntryPointStillWakingUp();

  await system.openTheApp();

  await expect(system.status()).toHaveText(en.opening.wakingUp);
  expect(await system.findAccessibilityViolations()).toEqual([]);
});

test("Given an entry point that cannot be reached, when a visitor opens the app, then it offers to retry, with no accessibility violation", async ({
  page,
}) => {
  const system = createSystemUnderTest(page);
  await system.givenAnEntryPointThatCannotBeReached();

  await system.openTheApp();

  await expect(system.status()).toHaveText(en.opening.failed);
  expect(await system.findAccessibilityViolations()).toEqual([]);
});
