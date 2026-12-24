import { expect, test } from "vitest";
import { HUDDLE_GROUPS } from "../src/huddle/current-huddle.ts";
import en from "../src/locales/en.json" with { type: "json" };
import { createSystemUnderTest } from "./huddle.system.ts";

const TITLE = "Guard rail missing";
const { actions, notices, statesInSentence } = en.huddle;

const sayingTheTicketIs = (notice: string, state: string) =>
  notice.replace("{state}", state);

test("Given a ticket in each state, when the team lead opens the huddle, then each ticket offers only the actions its state allows", async () => {
  using system = createSystemUnderTest();
  system.givenTheHuddleShows(
    { title: "Seal not airtight", state: "reported" },
    { title: "Compressed air leak", state: "taken_on" },
    { title: "Slippery floor", state: "resolved" },
    { title: "Training record missing", state: "closed" },
  );

  await system.givenTheHuddleOpened();

  expect(system.actionsOfferedOn("Seal not airtight")).toEqual([
    actions.takeOn,
  ]);
  expect(system.actionsOfferedOn("Compressed air leak")).toEqual([
    actions.resolve,
  ]);
  expect(system.actionsOfferedOn("Slippery floor")).toEqual([
    actions.verified,
    actions.refuted,
  ]);
  expect(system.actionsOfferedOn("Training record missing")).toEqual([]);
});

test.for([
  { state: "reported", action: actions.takeOn, now: statesInSentence.takenOn },
  {
    state: "taken_on",
    action: actions.resolve,
    now: statesInSentence.resolved,
  },
  { state: "resolved", action: actions.verified, now: statesInSentence.closed },
  { state: "resolved", action: actions.refuted, now: statesInSentence.takenOn },
] as const)(
  "Given a ticket in the state $state, when the team lead records '$action', then a toast says it is now $now and nothing stays on the ticket",
  async ({ state, action, now }) => {
    using system = createSystemUnderTest();
    system.givenTheHuddleShows({ title: TITLE, state });
    await system.givenTheHuddleOpened();

    await system.act(TITLE, action);

    expect(system.toasts()).toEqual([sayingTheTicketIs(notices.applied, now)]);
    expect(system.noticeOn(TITLE)).toBeUndefined();
  },
);

test("Given a reported ticket, when the team lead takes it on, then the screen offers to resolve it", async () => {
  using system = createSystemUnderTest();
  await system.givenTheHuddleOpened();

  await system.act(TITLE, actions.takeOn);

  expect(system.actionsOfferedOn(TITLE)).toEqual([actions.resolve]);
});

test("Given two reported tickets, when the team lead takes both on, then both toasts stack", async () => {
  using system = createSystemUnderTest();
  system.givenTheHuddleShows(
    { title: "Seal not airtight", state: "reported" },
    { title: "Compressed air leak", state: "reported" },
  );
  await system.givenTheHuddleOpened();
  await system.act("Seal not airtight", actions.takeOn);

  await system.act("Compressed air leak", actions.takeOn);

  const takenOn = sayingTheTicketIs(notices.applied, statesInSentence.takenOn);
  expect(system.toasts()).toEqual([takenOn, takenOn]);
});

test("Given a reported ticket, when the team lead takes it on, then a screen reader hears the toast", async () => {
  using system = createSystemUnderTest();
  await system.givenTheHuddleOpened();

  await system.act(TITLE, actions.takeOn);

  expect(await system.toastsAnnounced()).toEqual([
    sayingTheTicketIs(notices.applied, statesInSentence.takenOn),
  ]);
});

test("Given a toast saying a ticket is taken on, when the team lead dismisses it, then it goes away", async () => {
  using system = createSystemUnderTest();
  await system.givenTheHuddleOpened();
  await system.act(TITLE, actions.takeOn);

  await system.dismissTheToast();

  expect(system.toasts()).toEqual([]);
});

test("Given a reported ticket a colleague took on after the huddle showed it, when the team lead takes it on in the version shown, then the screen says a colleague changed it, shows it taken on, and offers to resolve it", async () => {
  using system = createSystemUnderTest();
  system.givenV2Answers("changed by a colleague");
  await system.givenTheHuddleOpened();

  await system.act(TITLE, actions.takeOn);

  expect(system.versionsSent()).toEqual([system.versionShown]);
  expect(system.noticeOn(TITLE)).toBe(
    sayingTheTicketIs(notices.changedByAColleague, statesInSentence.takenOn),
  );
  expect(system.toasts()).toEqual([]);
  expect(system.actionsOfferedOn(TITLE)).toEqual([actions.resolve]);
});

test("Given a resolved ticket whose state no longer allows a verification, when the team lead records it as verified, then the screen says the action is not possible from the ticket's state", async () => {
  using system = createSystemUnderTest();
  system.givenTheHuddleShows({ title: TITLE, state: "resolved" });
  system.givenV2Answers("not allowed");
  await system.givenTheHuddleOpened();

  await system.act(TITLE, actions.verified);

  expect(system.noticeOn(TITLE)).toBe(notices.notAllowed);
  expect(system.toasts()).toEqual([]);
});

test("Given a reported ticket deleted after the huddle showed it, when the team lead takes it on, then the screen says it was deleted and offers no action on it", async () => {
  using system = createSystemUnderTest();
  system.givenV2Answers("deleted");
  await system.givenTheHuddleOpened();

  await system.act(TITLE, actions.takeOn);

  expect(system.noticeOn(TITLE)).toBe(notices.deleted);
  expect(system.actionsOfferedOn(TITLE)).toEqual([]);
  expect(system.toasts()).toEqual([]);
});

test("Given v2 out of reach, when the team lead takes a ticket on, then the ticket says the action did not reach the shop floor and offers it again", async () => {
  using system = createSystemUnderTest();
  system.givenV2Answers("failed");
  await system.givenTheHuddleOpened();

  await system.act(TITLE, actions.takeOn);

  expect(system.noticeOn(TITLE)).toBe(notices.failed);
  expect(system.actionsOfferedOn(TITLE)).toEqual([actions.takeOn]);
  expect(system.toasts()).toEqual([]);
});

test("Given a huddle with no stalled ticket, when the team lead opens it, then the stalled group says, as good news, that nothing is stalled", async () => {
  using system = createSystemUnderTest();

  await system.givenTheHuddleOpened();

  expect(system.emptyStateOf("stalled")).toBe(en.huddle.empty.stalled);
});

test("Given a ticket the team lead took on, when they visit the report tab and come back, then the huddle still shows it taken on, as they left it", async () => {
  using system = createSystemUnderTest();
  await system.givenTheHuddleOpened();
  await system.act(TITLE, actions.takeOn);

  await system.visitTheReportTabAndComeBack();

  expect(system.stateShownOn(TITLE)).toBe(en.huddle.states.takenOn);
  expect(system.actionsOfferedOn(TITLE)).toEqual([actions.resolve]);
});

test("Given v2 that has not read the huddle yet, when the team lead opens it, then it shows as skeleton tiles and ticket cards and the reading is still announced in words", async () => {
  using system = createSystemUnderTest();
  system.givenV2HasNotReadTheHuddleYet();

  await system.givenTheHuddleOpened();

  expect(system.skeletonTiles()).toBe(HUDDLE_GROUPS.length);
  expect(system.skeletonTicketCards()).toBeGreaterThan(0);
  expect(system.loadingAnnounced()).toBe(en.huddle.reading);
});

test("Given v2 that has not answered yet, when the team lead takes a ticket on with a double tap, then its button shows a spinner, cannot be pressed, and v2 receives the command once", async () => {
  using system = createSystemUnderTest();
  system.givenV2HasNotAnsweredYet();
  await system.givenTheHuddleOpened();

  await system.actWithADoubleTap(TITLE, actions.takeOn);

  expect(system.actionShownBusy(TITLE, actions.takeOn)).toBe(true);
  expect(system.versionsSent()).toHaveLength(1);
});

test("Given v2 that has not answered yet, when the team lead ends the huddle with a double tap, then End the huddle shows a spinner, cannot be pressed, and v2 receives the ending once", async () => {
  using system = createSystemUnderTest();
  system.givenV2HasNotAnsweredYet();
  await system.givenTheHuddleOpened();

  await system.endWithADoubleTap();

  expect(system.endShownBusy()).toBe(true);
  expect(system.endingsSent()).toBe(1);
});

test("Given v2 that fails to end the huddle, when the team lead ends it, then End the huddle no longer shows a spinner and says the huddle could not be ended", async () => {
  using system = createSystemUnderTest();
  system.givenV2FailsToEndTheHuddle();
  await system.givenTheHuddleOpened();

  await system.end();

  expect(system.endShownBusy()).toBe(false);
  expect(system.endingNotice()).toBe(en.huddle.endingFailed);
});
