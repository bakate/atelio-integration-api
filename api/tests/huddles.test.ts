import { assert, assertEquals, assertExists } from "@std/assert";
import {
  FIRST_HUDDLE_COVERS,
  HUDDLES_RUN,
  STALLED_AFTER,
  VERIFICATION_DUE_AFTER,
} from "../src/huddles.ts";
import { HUDDLE_ENDING_ERRORS } from "../src/huddle-operations.ts";
import { v2Problems } from "../src/problem.ts";
import {
  COLLEAGUE,
  createConcurrentSystemUnderTest,
  createSystemUnderTest,
  days,
  hours,
  TEAM_LEAD,
} from "./huddles.system.ts";

const AN_HOUR = hours(1);

Deno.test("Given tickets reported before and since the last huddle, when the team lead opens the huddle, then it shows as new only those reported since, and counts the others", async () => {
  await using system = await createSystemUnderTest();
  await system.givenTicketReported("Before the huddle", { ago: days(2) });
  await system.givenLastHuddleEnded({ ago: days(1) });
  await system.givenTicketReported("Since the huddle", { ago: hours(20) });

  const huddle = await system.openHuddleAsTeamLead();

  assertEquals(huddle.new, ["Since the huddle"]);
  assertEquals(huddle.otherCount, 1);
});

Deno.test("Given tickets taken on, one unchanged for more than 3 days, when the team lead opens the huddle an hour after the last one, then it shows that one as stalled", async () => {
  await using system = await createSystemUnderTest();
  await system.givenTicketTakenOn("Unchanged", {
    unchangedFor: STALLED_AFTER.add(AN_HOUR),
  });
  await system.givenTicketTakenOn("Changed lately", {
    unchangedFor: STALLED_AFTER.subtract(AN_HOUR),
  });
  await system.givenLastHuddleEnded({ ago: AN_HOUR });

  const huddle = await system.openHuddleAsTeamLead();

  assertEquals(huddle.stalled, ["Unchanged"]);
  assertEquals(huddle.otherCount, 1);
});

Deno.test("Given resolved tickets, one resolved for 7 days or more, when the team lead opens the huddle an hour after the last one, then it shows that one's verification as due", async () => {
  await using system = await createSystemUnderTest();
  await system.givenTicketResolved("Resolved long ago", {
    resolvedFor: VERIFICATION_DUE_AFTER.add(AN_HOUR),
  });
  await system.givenTicketResolved("Resolved lately", {
    resolvedFor: VERIFICATION_DUE_AFTER.subtract(AN_HOUR),
  });
  await system.givenLastHuddleEnded({ ago: AN_HOUR });

  const huddle = await system.openHuddleAsTeamLead();

  assertEquals(huddle.verificationDue, ["Resolved long ago"]);
  assertEquals(huddle.otherCount, 1);
});

Deno.test("Given tickets deleted before and since the last huddle, when the team lead opens the huddle, then it shows as deleted only those deleted since, and counts no tombstone", async () => {
  await using system = await createSystemUnderTest();
  await system.givenTicketDeleted("Deleted before", { ago: days(2) });
  await system.givenLastHuddleEnded({ ago: days(1) });
  await system.givenTicketDeleted("Deleted since", { ago: hours(20) });

  const huddle = await system.openHuddleAsTeamLead();

  assertEquals(huddle.deleted, ["Deleted since"]);
  assertEquals(huddle.otherCount, 0);
});

Deno.test("Given a closed ticket in the zone and new tickets outside it, when the team lead opens the huddle, then only the zone's tickets count, outside every group", async () => {
  await using system = await createSystemUnderTest();
  await system.givenLastHuddleEnded({ ago: days(1) });
  await system.givenTicketClosed("Closed");
  await system.givenTicketReported("On the site", {
    ago: AN_HOUR,
    on: "Dairy > Site A",
  });
  await system.givenTicketReported("On another site", {
    ago: AN_HOUR,
    on: "Dairy > Site B",
  });

  const huddle = await system.openHuddleAsTeamLead();

  assertEquals(huddle.new, []);
  assertEquals(huddle.otherCount, 1);
});

Deno.test("Given new tickets of every SQCDP category, when the team lead opens the huddle, then they come safety first, then quality, cost, delivery and people, the oldest first within one", async () => {
  await using system = await createSystemUnderTest();
  await system.givenLastHuddleEnded({ ago: days(1) });
  await system.givenTicketReported("People", {
    ago: hours(20),
    category: "people",
  });
  await system.givenTicketReported("Delivery", {
    ago: hours(19),
    category: "delivery",
  });
  await system.givenTicketReported("Later safety", {
    ago: hours(2),
    category: "safety",
  });
  await system.givenTicketReported("Cost", {
    ago: hours(18),
    category: "cost",
  });
  await system.givenTicketReported("Earlier safety", {
    ago: hours(10),
    category: "safety",
  });
  await system.givenTicketReported("Quality", {
    ago: hours(17),
    category: "quality",
  });

  const huddle = await system.openHuddleAsTeamLead();

  assertEquals(huddle.new, [
    "Earlier safety",
    "Later safety",
    "Quality",
    "Cost",
    "Delivery",
    "People",
  ]);
});

Deno.test("Given stalled tickets of quality and safety, when the team lead opens the huddle, then the safety ones come first, the oldest first", async () => {
  await using system = await createSystemUnderTest();
  await system.givenLastHuddleEnded({ ago: AN_HOUR });
  await system.givenTicketTakenOn("Quality", {
    unchangedFor: STALLED_AFTER.add(days(5)),
    category: "quality",
  });
  await system.givenTicketTakenOn("Later safety", {
    unchangedFor: STALLED_AFTER.add(days(1)),
    category: "safety",
    reported: days(10),
  });
  await system.givenTicketTakenOn("Earlier safety", {
    unchangedFor: STALLED_AFTER.add(days(2)),
    category: "safety",
    reported: days(20),
  });

  const huddle = await system.openHuddleAsTeamLead();

  assertEquals(huddle.stalled, ["Earlier safety", "Later safety", "Quality"]);
});

Deno.test("Given a ticket reported since the last huddle and already stalled, when the team lead opens the huddle, then it shows once, as new", async () => {
  await using system = await createSystemUnderTest();
  await system.givenLastHuddleEnded({ ago: days(6) });
  await system.givenTicketTakenOn("Reported then stalled", {
    unchangedFor: STALLED_AFTER.add(AN_HOUR),
    reported: days(5),
  });

  const huddle = await system.openHuddleAsTeamLead();

  assertEquals(huddle.new, ["Reported then stalled"]);
  assertEquals(huddle.stalled, []);
});

Deno.test("Given a zone that never held a huddle, when its team lead opens the first one, then it shows as new the tickets of the last 7 days", async () => {
  await using system = await createSystemUnderTest();
  await system.givenTicketReported("Within the week", {
    ago: FIRST_HUDDLE_COVERS.subtract(AN_HOUR),
  });
  await system.givenTicketReported("Before the week", {
    ago: FIRST_HUDDLE_COVERS.add(AN_HOUR),
  });

  const huddle = await system.openHuddleAsTeamLead();

  assertEquals(huddle.new, ["Within the week"]);
  assertEquals(huddle.otherCount, 1);
});

Deno.test("Given a new ticket, when the team lead opens the huddle, then it shows the ticket as reading it does", async () => {
  await using system = await createSystemUnderTest();
  await system.givenLastHuddleEnded({ ago: days(1) });
  await system.givenTicketReported("Guard rail missing", {
    ago: AN_HOUR,
    category: "safety",
  });

  const { shown, read } = await system.readNewTicketsOfTheHuddle();

  assertEquals(shown, read);
});

Deno.test("Given an operator, when they ask for the huddle, then it answers 403: their role does not run huddles", async () => {
  await using system = await createSystemUnderTest();

  const { status, body } = await system.askForHuddleAsOperator();

  assertEquals(status, 403);
  assertEquals(
    body,
    v2Problems.missingPermission(HUDDLES_RUN, "demo session"),
  );
});

Deno.test("Given an integration client, when it asks for the huddle, then it answers 403: an API key never runs a huddle", async () => {
  await using system = await createSystemUnderTest();

  const { status, body } = await system.askForHuddleWithApiKey();

  assertEquals(status, 403);
  assertEquals(body, v2Problems.missingPermission(HUDDLES_RUN, "API key"));
});

Deno.test("Given the team lead's huddle, when they end it, then it records who ran it and when, and the next huddle says so", async () => {
  await using system = await createSystemUnderTest();
  const huddle = await system.openHuddleAsTeamLead();

  const { status, ended } = await system.endHuddle(huddle);

  assertEquals(status, 201);
  assertEquals(ended?.ranBy, TEAM_LEAD);
  assert(system.wasJustNow(ended?.endedAt ?? ""), ended?.endedAt);
  const next = await system.openHuddleAsTeamLead();
  assertEquals(next.lastHuddle, ended);
});

Deno.test("Given a huddle with new, stalled, due and deleted tickets, when the team lead ends it and opens the next one, then the next shows only the stalled tickets and the verifications due", async () => {
  await using system = await createSystemUnderTest();
  await system.givenLastHuddleEnded({ ago: days(1) });
  await system.givenTicketReported("Reported", { ago: hours(20) });
  await system.givenTicketDeleted("Deleted", { ago: hours(20) });
  await system.givenTicketTakenOn("Stalled", {
    unchangedFor: STALLED_AFTER.add(AN_HOUR),
  });
  await system.givenTicketResolved("Due", {
    resolvedFor: VERIFICATION_DUE_AFTER.add(AN_HOUR),
  });
  await system.endHuddle(await system.openHuddleAsTeamLead());

  const next = await system.openHuddleAsTeamLead();

  assertEquals(next.new, []);
  assertEquals(next.deleted, []);
  assertEquals(next.stalled, ["Stalled"]);
  assertEquals(next.verificationDue, ["Due"]);
  assertEquals(next.otherCount, 1);
});

Deno.test("Given a ticket reported while the huddle is open, when the team lead ends it, then the next huddle shows that ticket as new", async () => {
  await using system = await createSystemUnderTest();
  await system.givenLastHuddleEnded({ ago: days(1) });
  await system.givenTicketReported("Seen at the huddle", { ago: hours(20) });
  const huddle = await system.openHuddleAsTeamLead();
  await system.reportTicketNow("Reported during the huddle");

  await system.endHuddle(huddle);

  const next = await system.openHuddleAsTeamLead();
  assertEquals(next.new, ["Reported during the huddle"]);
});

Deno.test("Given a huddle ended by one team lead, when a colleague of the zone opens the next one on their own device, then it starts where the first stopped and says who ended it", async () => {
  await using system = await createSystemUnderTest();
  await system.givenLastHuddleEnded({ ago: days(1) });
  await system.givenTicketReported("Reviewed", { ago: hours(20) });
  const { ended } = await system.endHuddle(
    await system.openHuddleAsTeamLead(COLLEAGUE),
  );

  const next = await system.openHuddleAsTeamLead(TEAM_LEAD);

  assertEquals(next.new, []);
  assertEquals(next.lastHuddle, ended);
  assertEquals(next.lastHuddle?.ranBy, COLLEAGUE);
});

Deno.test("Given a ticket reported in a transaction committed late, during a huddle that saw a later change, when the team lead ends it and opens the next one, then the next one shows it as new", async () => {
  await using system = await createConcurrentSystemUnderTest();
  await system.givenLastHuddleEnded({ ago: days(1) });
  await system.givenTicketReported("Reported long ago", { ago: days(5) });
  const lateReport = await system.reportTicketWithoutCommitting(
    "Committed late",
  );
  await system.takeOnTicketNow("Reported long ago");
  const huddle = await system.openHuddleAsTeamLead();
  const { ended } = await system.endHuddle(huddle);

  await lateReport.commit();

  const next = await system.openHuddleAsTeamLead();
  assertExists(ended);
  assertEquals(next.new, ["Committed late"]);
});

Deno.test("Given a huddle just ended, when the team lead ends it again with nothing changed, then it answers the last huddle and records nothing new", async () => {
  await using system = await createSystemUnderTest();
  await system.givenTicketReported("Reviewed", { ago: hours(20) });
  const { ended } = await system.endHuddle(await system.openHuddleAsTeamLead());
  const again = await system.openHuddleAsTeamLead(COLLEAGUE);

  const { status, ended: answered } = await system.endHuddle(again);

  assertEquals(status, 200);
  assertEquals(answered, ended);
  const next = await system.openHuddleAsTeamLead();
  assertEquals(next.lastHuddle, ended);
});

Deno.test("Given a huddle a colleague ended after it was opened, when the team lead ends their own, then it records nothing new and the next huddle does not go back", async () => {
  await using system = await createSystemUnderTest();
  await system.givenLastHuddleEnded({ ago: days(1) });
  const stale = await system.openHuddleAsTeamLead();
  await system.reportTicketNow("Reviewed by the colleague");
  const { ended } = await system.endHuddle(
    await system.openHuddleAsTeamLead(COLLEAGUE),
  );

  const { status, ended: answered } = await system.endHuddle(stale);

  assertEquals(status, 200);
  assertEquals(answered, ended);
  const next = await system.openHuddleAsTeamLead();
  assertEquals(next.new, []);
});

Deno.test("Given a cursor that was changed, when the team lead ends the huddle with it, then it answers 400", async () => {
  await using system = await createSystemUnderTest();
  const { cursor } = await system.openHuddleAsTeamLead();

  const { status, body } = await system.endHuddleWithCursor(`${cursor}x`);

  assertEquals(status, 400);
  assertEquals(
    body,
    v2Problems.invalidHuddleEnding(HUDDLE_ENDING_ERRORS["malformed"]),
  );
});

Deno.test("Given no cursor, when the team lead ends the huddle, then it answers 400", async () => {
  await using system = await createSystemUnderTest();

  const { status, body } = await system.endHuddleWithCursor(undefined);

  assertEquals(status, 400);
  assertEquals(
    body,
    v2Problems.invalidHuddleEnding(HUDDLE_ENDING_ERRORS["missing"]),
  );
});

Deno.test("Given the cursor of another branch's huddle, when the team lead ends their huddle with it, then it answers 400", async () => {
  await using system = await createSystemUnderTest();
  const { cursor } = await system.openHuddleAsTeamLeadOfAnotherZone();

  const { status, body } = await system.endHuddleWithCursor(cursor);

  assertEquals(status, 400);
  assertEquals(
    body,
    v2Problems.invalidHuddleEnding(HUDDLE_ENDING_ERRORS["from another scope"]),
  );
});

Deno.test("Given a cursor built for a time to come, when the team lead ends the huddle with it, then it answers 400 and the next huddle still shows the tickets reported since the last one", async () => {
  await using system = await createSystemUnderTest();
  await system.givenLastHuddleEnded({ ago: days(1) });
  await system.givenTicketReported("Reported since", { ago: hours(20) });

  const { status, body } = await system.endHuddleWithCursorFromTheFuture();

  assertEquals(status, 400);
  assertEquals(
    body,
    v2Problems.invalidHuddleEnding(HUDDLE_ENDING_ERRORS["ahead"]),
  );
  const next = await system.openHuddleAsTeamLead();
  assertEquals(next.new, ["Reported since"]);
});

Deno.test("Given an operator, when they end a huddle, then it answers 403: their role does not run huddles", async () => {
  await using system = await createSystemUnderTest();
  const { cursor } = await system.openHuddleAsTeamLead();

  const { status, body } = await system.endHuddleAsOperator(cursor);

  assertEquals(status, 403);
  assertEquals(
    body,
    v2Problems.missingPermission(HUDDLES_RUN, "demo session"),
  );
});
