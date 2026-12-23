import { assertEquals } from "@std/assert";
import {
  FIRST_HUDDLE_COVERS,
  HUDDLES_RUN,
  STALLED_AFTER,
  VERIFICATION_DUE_AFTER,
} from "../src/huddles.ts";
import { v2Problems } from "../src/problem.ts";
import { createSystemUnderTest, days, hours } from "./huddles.system.ts";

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
