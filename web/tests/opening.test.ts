import { expect, test } from "vitest";
import { i18n } from "../src/i18n.ts";
import {
  GIVE_UP_AFTER_SECONDS,
  USUAL_WAKE_UP_SECONDS,
  WAKING_UP_AFTER_SECONDS,
} from "../src/shop-floor/opening.ts";
import { createSystemUnderTest } from "./opening.system.ts";

const { t } = i18n.global;

const SLOW_WAKE_UP_SECONDS = USUAL_WAKE_UP_SECONDS - 20;
const LONGER_THAN_USUAL_SECONDS = USUAL_WAKE_UP_SECONDS + 15;

test("Given an entry point that is awake, when a visitor opens the app, then the network indicator says online without the app ever saying it is waking up", async () => {
  using system = createSystemUnderTest();
  system.givenTheEntryPoint({
    answersAfterSeconds: WAKING_UP_AFTER_SECONDS - 1,
  });

  const moments = await system.openTheAppAndWatchFor(
    WAKING_UP_AFTER_SECONDS + 1,
  );

  expect(moments.map(({ status }) => status)).not.toContain(
    t("opening.wakingUp"),
  );
  expect(moments.map(({ progress }) => progress)).toEqual(
    moments.map(() => undefined),
  );
  expect(moments.at(-1)?.status).toBe(t("network.online"));
});

test("Given an entry point that takes 40 seconds to wake up, when a visitor opens the app, then it says the shop floor is waking up after a few seconds, shows the time waited, then the network indicator says online", async () => {
  using system = createSystemUnderTest();
  system.givenTheEntryPoint({ answersAfterSeconds: SLOW_WAKE_UP_SECONDS });

  const moments = await system.openTheAppAndWatchFor(SLOW_WAKE_UP_SECONDS);

  expect(moments[WAKING_UP_AFTER_SECONDS - 1]).toEqual({
    status: t("opening.connecting"),
    progress: undefined,
  });
  expect(moments[WAKING_UP_AFTER_SECONDS + 2]).toEqual({
    status: t("opening.wakingUp"),
    progress: t("opening.waited", {
      seconds: WAKING_UP_AFTER_SECONDS + 2,
      usual: USUAL_WAKE_UP_SECONDS,
    }),
  });
  expect(moments.at(-1)?.status).toBe(t("network.online"));
});

test("Given an entry point that takes longer than usual to wake up, when a visitor waits, then the app stops measuring progress and says it is taking longer than usual", async () => {
  using system = createSystemUnderTest();
  system.givenTheEntryPoint({ neverAnswers: true });

  const moments = await system.openTheAppAndWatchFor(LONGER_THAN_USUAL_SECONDS);

  expect(moments.at(-1)).toEqual({
    status: t("opening.longerThanUsual"),
    progress: "indeterminate",
  });
});

test("Given an entry point that never answers, when a visitor waits two minutes, then the app says the shop floor did not answer and offers to retry", async () => {
  using system = createSystemUnderTest();
  system.givenTheEntryPoint({ neverAnswers: true });

  const moments = await system.openTheAppAndWatchFor(GIVE_UP_AFTER_SECONDS);

  expect(moments.at(-1)).toEqual({
    status: t("opening.failed"),
    progress: undefined,
  });
  expect(system.canRetry()).toBe(true);
});

test("Given an entry point that cannot be reached, when a visitor opens the app, then it says the shop floor did not answer and offers to retry", async () => {
  using system = createSystemUnderTest();
  system.givenTheEntryPoint({ cannotBeReached: true });

  const moments = await system.openTheAppAndWatchFor(0);

  expect(moments.at(-1)?.status).toBe(t("opening.failed"));
  expect(system.canRetry()).toBe(true);
});

test("Given an entry point that answers with an error, when a visitor opens the app, then it says the shop floor did not answer and offers to retry", async () => {
  using system = createSystemUnderTest();
  system.givenTheEntryPoint({ failsWith: 502 });

  const moments = await system.openTheAppAndWatchFor(0);

  expect(moments.at(-1)?.status).toBe(t("opening.failed"));
  expect(system.canRetry()).toBe(true);
});

test("Given an app whose first call failed, when the visitor retries and the entry point answers, then the network indicator says online", async () => {
  using system = createSystemUnderTest();
  system.givenTheEntryPoint(
    { cannotBeReached: true },
    { answersAfterSeconds: 0 },
  );
  await system.givenTheAppOpened();

  await system.retryAndWait();

  expect(system.readMoment().status).toBe(t("network.online"));
  expect(system.canRetry()).toBe(false);
});
