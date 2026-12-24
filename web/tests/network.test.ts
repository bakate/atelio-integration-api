import { expect, test } from "vitest";
import { i18n } from "../src/i18n.ts";
import { createSystemUnderTest } from "./network.system.ts";

const { t } = i18n.global;

test("Given the shop floor ready, when an operator acts, then the network indicator says online", async () => {
  using system = createSystemUnderTest();

  await system.pickTheOperator();

  expect(system.indicator()).toBe(t("network.online"));
});

test("Given an operator acting, when the browser goes offline, then the network indicator says offline with no report waiting", async () => {
  using system = createSystemUnderTest();
  await system.givenTheOperatorActing();

  await system.goOffline();

  expect(system.indicator()).toBe(t("network.offline", 0));
});

test("Given an operator offline with a report waiting, when they report another deviation, then the network indicator counts both reports waiting in the send queue", async () => {
  using system = createSystemUnderTest();
  await system.givenTheOperatorActing();
  await system.givenTheBrowserOffline();
  await system.givenADeviationReported("Guard rail missing");

  await system.reportADeviation("Seal not airtight");

  expect(system.indicator()).toBe(t("network.offline", 2));
});

test("Given an operator offline with a report waiting, when the browser comes back online, then the network indicator says online", async () => {
  using system = createSystemUnderTest();
  await system.givenTheOperatorActing();
  await system.givenTheBrowserOffline();
  await system.givenADeviationReported("Guard rail missing");

  await system.comeBackOnline();

  expect(system.indicator()).toBe(t("network.online"));
});

test("Given an operator with nothing to send, offline, when the browser comes back online, then no call reaches v2", async () => {
  using system = createSystemUnderTest();
  await system.givenTheOperatorActing();
  await system.givenTheBrowserOffline();
  const callsBefore = system.callsToV2();

  await system.comeBackOnline();

  expect(system.callsToV2()).toBe(callsBefore);
});

test("Given an operator with nothing to send, offline, when a minute passes, then the network indicator never calls v2", async () => {
  using system = createSystemUnderTest();
  await system.givenTheOperatorActing();
  await system.givenTheBrowserOffline();
  const callsBefore = system.callsToV2();

  await system.waitSeconds(60);

  expect(system.callsToV2()).toBe(callsBefore);
});

test("Given a report left waiting on the device at an earlier visit, when the operator acts again offline, then the network indicator counts it", async () => {
  using system = createSystemUnderTest();
  await system.givenTheOperatorActing();
  await system.givenTheBrowserOffline();
  await system.givenADeviationReported("Guard rail missing");

  await system.reopenTheAppAsTheOperator();

  expect(system.indicator()).toBe(t("network.offline", 1));
});
