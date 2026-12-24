import { expect, test } from "vitest";
import { TOAST_MILLISECONDS } from "../src/design/toasts.ts";
import {
  TITLE_COUNT_SHOWN_FROM,
  TITLE_MAXIMUM_LENGTH,
} from "../src/report/report-draft.ts";
import { createSystemUnderTest } from "./report.system.ts";

test("Given a report sent with a double tap whose second answer comes late, when the operator starts the next report in between, then the late answer leaves it as typed", async () => {
  using system = createSystemUnderTest();
  system.givenReportsAnsweredAfter(1, 3);
  await system.givenTheOperatorActing();
  await system.sendWithADoubleTap("Guard rail missing");
  await system.waitSeconds(1);
  await system.writeReport("Seal not airtight");

  await system.waitSeconds(2);

  expect(system.titleTyped()).toBe("Seal not airtight");
  expect(system.toasts()).toEqual([
    system.recordedMessage("Guard rail missing"),
  ]);
});

test("Given a demo session that ended, when the operator sends a report, then the form tells them to pick their member again", async () => {
  using system = createSystemUnderTest();
  system.givenTheDemoSessionEnded();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");

  await system.send();

  expect(system.notice()).toBe(system.sessionEndedMessage());
  expect(system.toasts()).toEqual([]);
});

test("Given a report sent without network, when the network stays cut, then it is sent again after 1, 2, then 4 seconds", async () => {
  using system = createSystemUnderTest();
  system.givenTheNetworkCut();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");
  await system.send();

  await system.waitSeconds(7);

  expect(system.secondsBetweenReportsSent()).toEqual([1, 2, 4]);
  expect(system.reportsSentFromTheDevice()).toEqual([
    system.queuedAs("Guard rail missing", "waiting"),
  ]);
});

test("Given a report written, when the operator sends it, then a toast says it is recorded and nothing stays in the form", async () => {
  using system = createSystemUnderTest();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");

  await system.send();

  expect(system.toasts()).toEqual([
    system.recordedMessage("Guard rail missing"),
  ]);
  expect(system.notice()).toBe("");
});

test("Given no network, when the operator sends a report, then a toast says it waits on the device and nothing stays in the form", async () => {
  using system = createSystemUnderTest();
  system.givenTheNetworkCut();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");

  await system.send();

  expect(system.toasts()).toEqual([
    system.waitingMessage("Guard rail missing"),
  ]);
  expect(system.notice()).toBe("");
});

test("Given a report with a category but no title, when the operator sends it, then its problem shows in the form and no toast appears", async () => {
  using system = createSystemUnderTest();
  await system.givenTheOperatorActing();
  await system.writeReport("");

  await system.send();

  expect(system.problems()).toEqual([system.noTitleMessage()]);
  expect(system.toasts()).toEqual([]);
});

test("Given a toast saying a report is recorded, when the operator waits, then it goes away by itself", async () => {
  using system = createSystemUnderTest();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");
  await system.send();

  await system.waitSeconds(TOAST_MILLISECONDS / 1000);

  expect(system.toasts()).toEqual([]);
});

test("Given a report waiting for the network, when the network returns, then it is sent at once and the screen says it is recorded", async () => {
  using system = createSystemUnderTest();
  system.givenTheNetworkCut();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");
  await system.send();
  system.givenTheNetworkRestored();

  await system.networkReturns();

  expect(system.toasts()).toEqual([
    system.waitingMessage("Guard rail missing"),
    system.recordedMessage("Guard rail missing"),
  ]);
  expect(system.reportsSentFromTheDevice()).toEqual([
    system.queuedAs("Guard rail missing", "recorded"),
  ]);
});

test("Given a report sent without network, when it is sent again in vain, then the toast saying it waits is not repeated", async () => {
  using system = createSystemUnderTest();
  system.givenTheNetworkCut();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");
  await system.send();

  await system.waitSeconds(3);

  expect(system.secondsBetweenReportsSent()).toEqual([1, 2]);
  expect(system.toasts()).toEqual([
    system.waitingMessage("Guard rail missing"),
  ]);
});

test("Given two reports waiting for the network, when the network returns, then a toast says each is recorded", async () => {
  using system = createSystemUnderTest();
  system.givenTheNetworkCut();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");
  await system.send();
  await system.writeReport("Seal not airtight");
  await system.send();
  system.givenTheNetworkRestored();

  await system.networkReturns();

  expect(system.toasts()).toEqual([
    system.waitingMessage("Guard rail missing"),
    system.waitingMessage("Seal not airtight"),
    system.recordedMessage("Guard rail missing"),
    system.recordedMessage("Seal not airtight"),
  ]);
});

test("Given a report waiting for the network, when v2 refuses it once the network returns, then it comes back as the draft with its readable error", async () => {
  using system = createSystemUnderTest();
  system.givenTheNetworkCut();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");
  await system.send();
  system.givenTheNetworkRestored();
  system.givenReportsRefusedAsInvalid();

  await system.networkReturns();

  expect(system.titleTyped()).toBe("Guard rail missing");
  expect(system.notice()).toBe(system.invalidReportMessage());
  expect(system.reportsSentFromTheDevice()).toEqual([]);
  expect(system.toasts()).toEqual([
    system.waitingMessage("Guard rail missing"),
  ]);
});

test("Given a report half written, when the app reopens, then the operator finds it as they left it", async () => {
  using system = createSystemUnderTest();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail");

  await system.reopenTheApp();

  expect(system.titleTyped()).toBe("Guard rail");
});

test("Given a report recorded and the next one half written, when the app reopens, then only the next one is found", async () => {
  using system = createSystemUnderTest();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");
  await system.send();
  await system.writeReport("Seal");

  await system.reopenTheApp();

  expect(system.titleTyped()).toBe("Seal");
  expect(system.reportsSentFromTheDevice()).toEqual([]);
});

test("Given a report on its way, when the operator keeps typing before the answer arrives, then what they typed stays in the form", async () => {
  using system = createSystemUnderTest();
  system.givenReportsAnsweredAfter(1);
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");
  await system.send();
  await system.writeReport("Seal not airtight");

  await system.waitSeconds(1);

  expect(system.titleTyped()).toBe("Seal not airtight");
  expect(system.reportsSentFromTheDevice()).toEqual([
    system.queuedAs("Guard rail missing", "recorded"),
  ]);
});

test("Given a tab closed while its report was on its way, when the app reopens, then the report is sent again and recorded", async () => {
  using system = createSystemUnderTest();
  system.givenReportsAnsweredAfter(60);
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");
  await system.send();

  await system.reopenTheApp();

  expect(system.titleTyped()).toBe("");
  expect(system.reportsSentFromTheDevice()).toEqual([
    system.queuedAs("Guard rail missing", "recorded"),
  ]);
});

test("Given a report waiting for the network and a demo session that ended, when the network returns, then it comes back as the draft, telling them to pick their member again", async () => {
  using system = createSystemUnderTest();
  system.givenTheNetworkCut();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");
  await system.send();
  system.givenTheNetworkRestored();
  system.givenTheDemoSessionEnded();

  await system.networkReturns();

  expect(system.titleTyped()).toBe("Guard rail missing");
  expect(system.notice()).toBe(system.sessionEndedMessage());
});

test("Given a report waiting for the network and the next one being written, when v2 refuses the first once the network returns, then the one being written stays as typed", async () => {
  using system = createSystemUnderTest();
  system.givenTheNetworkCut();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");
  await system.send();
  await system.writeReport("Seal not airtight");
  system.givenTheNetworkRestored();
  system.givenReportsRefusedAsInvalid();

  await system.networkReturns();

  expect(system.titleTyped()).toBe("Seal not airtight");
  expect(system.reportsSentFromTheDevice()).toEqual([
    system.queuedAsRefused("Guard rail missing"),
  ]);
});

test("Given the app built without Sentry or Honeycomb, when the operator reports a deviation, then it is recorded as before, v2 receives no traceparent, and nothing is sent elsewhere", async () => {
  using system = createSystemUnderTest();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");

  await system.send();

  expect(system.toasts()).toEqual([
    system.recordedMessage("Guard rail missing"),
  ]);
  expect(system.tracedCalls()).toEqual([]);
  expect(system.originsCalled()).toEqual([system.entryPointOrigin()]);
});

test("Given v2 that has not listed the lines yet, when the operator opens the report form, then its line field shows as a skeleton and the listing is still announced in words", async () => {
  using system = createSystemUnderTest();
  system.givenV2HasNotListedTheLinesYet();

  await system.givenTheOperatorActing();

  expect(system.skeletonLineField()).toBe(1);
  expect(system.loadingAnnounced()).toBe(system.listingLines());
});

test("Given the operator, when they tap a category's tile, then that category is chosen and its tile alone is marked", async () => {
  using system = createSystemUnderTest();
  await system.givenTheOperatorActing();

  await system.chooseCategoryByItsTile("quality");

  expect(system.categoryChosen()).toBe("quality");
  expect(system.tilesMarkedChosen()).toEqual(["quality"]);
});

test("Given a title short of its limit, when the operator types it, then no count of its characters shows", async () => {
  using system = createSystemUnderTest();
  await system.givenTheOperatorActing();

  await system.typeTitle("x".repeat(TITLE_COUNT_SHOWN_FROM - 1));

  expect(system.titleDescription()).toBe("");
});

test("Given a title near its limit, when the operator types it, then the title tells its count of characters", async () => {
  using system = createSystemUnderTest();
  await system.givenTheOperatorActing();

  await system.typeTitle("x".repeat(TITLE_MAXIMUM_LENGTH - 5));

  expect(system.titleDescription()).toBe(
    system.titleCountOf(TITLE_MAXIMUM_LENGTH - 5),
  );
});

test("Given a report with neither category nor title, when the operator sends it, then each problem shows beside its field and describes it", async () => {
  using system = createSystemUnderTest();
  await system.givenTheOperatorActing();

  await system.send();

  expect(system.categoriesDescription()).toBe(system.noCategoryMessage());
  expect(system.titleDescription()).toBe(system.noTitleMessage());
});

test("Given a report written, when the operator sends it and it is recorded, then the title has the focus, empty, for the next deviation", async () => {
  using system = createSystemUnderTest();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");

  await system.send();

  expect(system.titleHasTheFocus()).toBe(true);
  expect(system.titleTyped()).toBe("");
});

test("Given no network, when the operator sends a report and it is queued, then the title has the focus, empty, for the next deviation", async () => {
  using system = createSystemUnderTest();
  system.givenTheNetworkCut();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");

  await system.send();

  expect(system.titleHasTheFocus()).toBe(true);
  expect(system.titleTyped()).toBe("");
});

test("Given a report v2 refuses, when the operator sends it, then the focus stays where it was", async () => {
  using system = createSystemUnderTest();
  system.givenReportsRefusedAsInvalid();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");

  await system.send();

  expect(system.titleHasTheFocus()).toBe(false);
});

test("Given the problems of a report sent without category or title, when the operator chooses a category, then only the title's problem stays", async () => {
  using system = createSystemUnderTest();
  await system.givenTheOperatorActing();
  await system.send();

  await system.chooseCategoryByItsTile("safety");

  expect(system.problems()).toEqual([system.noTitleMessage()]);
});

test("Given a report sent with a double tap whose second answer comes late, when the operator writes the next report's details as it arrives, then the focus stays in the details", async () => {
  using system = createSystemUnderTest();
  system.givenReportsAnsweredAfter(1, 3);
  await system.givenTheOperatorActing();
  await system.sendWithADoubleTap("Guard rail missing");
  await system.waitSeconds(1);
  await system.writeDetails("Right side of the infeed");

  await system.waitSeconds(2);

  expect(system.detailsHaveTheFocus()).toBe(true);
});

test("Given a report waiting for the network and the next one on its way, when the first is refused and then the next one recorded, then the title has the focus to correct the first", async () => {
  using system = createSystemUnderTest();
  system.givenTheNetworkCut();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");
  await system.send();
  system.givenTheNetworkRestored();
  system.givenTheReportRefusedAsInvalid("Guard rail missing");
  system.givenTheReportRecordedAfter("Seal not airtight", 1);
  await system.writeReport("Seal not airtight");
  const sending = system.send();
  await system.networkReturns();

  await system.waitSeconds(1);
  await sending;

  expect(system.titleTyped()).toBe("Guard rail missing");
  expect(system.notice()).toBe(system.invalidReportMessage());
  expect(system.titleHasTheFocus()).toBe(true);
});
