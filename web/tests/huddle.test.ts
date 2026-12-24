import { expect, test } from "vitest";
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

test("Given a reported ticket, when the team lead takes it on, then the screen shows it taken on and offers to resolve it", async () => {
  using system = createSystemUnderTest();
  await system.givenTheHuddleOpened();

  await system.act(TITLE, actions.takeOn);

  expect(system.noticeOn(TITLE)).toBe(
    sayingTheTicketIs(notices.applied, statesInSentence.takenOn),
  );
  expect(system.actionsOfferedOn(TITLE)).toEqual([actions.resolve]);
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
  expect(system.actionsOfferedOn(TITLE)).toEqual([actions.resolve]);
});

test("Given a resolved ticket whose state no longer allows a verification, when the team lead records it as verified, then the screen says the action is not possible from the ticket's state", async () => {
  using system = createSystemUnderTest();
  system.givenTheHuddleShows({ title: TITLE, state: "resolved" });
  system.givenV2Answers("not allowed");
  await system.givenTheHuddleOpened();

  await system.act(TITLE, actions.verified);

  expect(system.noticeOn(TITLE)).toBe(notices.notAllowed);
});

test("Given a reported ticket deleted after the huddle showed it, when the team lead takes it on, then the screen says it was deleted and offers no action on it", async () => {
  using system = createSystemUnderTest();
  system.givenV2Answers("deleted");
  await system.givenTheHuddleOpened();

  await system.act(TITLE, actions.takeOn);

  expect(system.noticeOn(TITLE)).toBe(notices.deleted);
  expect(system.actionsOfferedOn(TITLE)).toEqual([]);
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

  expect(system.noticeOn(TITLE)).toBe(
    sayingTheTicketIs(notices.applied, statesInSentence.takenOn),
  );
  expect(system.actionsOfferedOn(TITLE)).toEqual([actions.resolve]);
});
