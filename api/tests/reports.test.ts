import { assertEquals, assertExists, assertNotEquals } from "@std/assert";
import { v2Problems } from "../src/problem.ts";
import {
  DESCRIPTION_MAXIMUM_LENGTH,
  IDEMPOTENCY_KEYS_KEPT_FOR,
  REPORT_ERRORS,
  TITLE_MAXIMUM_LENGTH,
} from "../src/reports.ts";
import {
  A_REPORT,
  createConcurrentSystemUnderTest,
  createSystemUnderTest,
  LINE,
  OTHER_LINE,
  type Sent,
  ZONE,
} from "./reports.system.ts";
import { nodeIdOf } from "./site-hierarchy.ts";

Deno.test("Given an operator, when they report a deviation on their line, then it answers 201 with the ticket, in the reported state", async () => {
  await using system = await createSystemUnderTest();

  const { status, body } = await system.reportAsOperator();

  assertEquals(status, 201);
  assertEquals(body.node_id, nodeIdOf(LINE));
  assertEquals(body.category, A_REPORT.category);
  assertEquals(body.title, A_REPORT.title);
  assertEquals(body.description, A_REPORT.description);
  assertEquals(body.state, "reported");
});

Deno.test("Given an operator, when they report a deviation without a description, then the ticket's description is empty", async () => {
  await using system = await createSystemUnderTest();

  const { status, body } = await system.reportAsOperator({
    description: undefined,
  });

  assertEquals(status, 201);
  assertEquals(body.description, "");
});

Deno.test("Given a report, when it is sent again with the same idempotency key, then it answers 200 with the same ticket, and the sync holds one ticket", async () => {
  await using system = await createSystemUnderTest();
  const first = await system.reportAsOperator();

  const again = await system.reportAsOperator({ key: first.key });

  assertEquals(again.status, 200);
  assertEquals(again.body, first.body);
  assertEquals(await system.syncEveryTicket(), [A_REPORT.title]);
});

Deno.test("Given a report, when its idempotency key is sent with another report, then it answers 422, and only the first ticket exists", async () => {
  await using system = await createSystemUnderTest();
  const { key } = await system.reportAsOperator();

  const { status, body } = await system.reportAsOperator({
    key,
    title: "Seal not airtight",
  });

  assertEquals(status, 422);
  assertEquals(body, v2Problems.idempotencyKeyReused);
  assertEquals(await system.syncEveryTicket(), [A_REPORT.title]);
});

Deno.test("Given a report sent more than 24 hours ago, when its idempotency key is sent again, then it answers 201 with a new ticket", async () => {
  await using system = await createSystemUnderTest();
  const first = await system.reportAsOperator();
  await system.givenReportSentAgo(
    first.key,
    IDEMPOTENCY_KEYS_KEPT_FOR.add({ minutes: 5 }),
  );

  const again = await system.reportAsOperator({ key: first.key });

  assertEquals(again.status, 201);
  assertNotEquals(again.body.id, first.body.id);
});

Deno.test("Given a report whose ticket was deleted since, when it is sent again with the same idempotency key, then it answers 410 with the tombstone, and creates no ticket", async () => {
  await using system = await createSystemUnderTest();
  const first = await system.reportAsOperator();
  await system.givenTicketDeleted(first.body.id);

  const again = await system.reportAsOperator({ key: first.key });

  assertEquals(again.status, 410);
  assertEquals(again.body.id, first.body.id);
  assertExists(again.body.deleted_at);
  assertEquals(await system.syncEveryTicket(), []);
});

Deno.test("Given an operator's double tap, when both reports arrive at once with one idempotency key, then one answers 201 and the other 200, and the sync holds one ticket", async () => {
  await using system = await createConcurrentSystemUnderTest();

  const statuses = await system.doubleTapAsOperator();

  assertEquals(statuses, [200, 201]);
  assertEquals(await system.syncEveryTicket(), [A_REPORT.title]);
});

Deno.test("Given a team lead, when they report a deviation on another line of their zone, then it answers 201", async () => {
  await using system = await createSystemUnderTest();

  const { status, body } = await system.reportAsTeamLead({ node: OTHER_LINE });

  assertEquals(status, 201);
  assertEquals(body.node_id, nodeIdOf(OTHER_LINE));
});

for (
  const [where, node] of [
    ["the zone above their line", ZONE],
    ["another line", OTHER_LINE],
    ["another site", "Dairy > Site B"],
    ["no node at all", "Unknown"],
  ] as const
) {
  Deno.test(`Given an operator, when they report a deviation on ${where}, then it answers 404, outside their branch`, async () => {
    await using system = await createSystemUnderTest();

    const { status, body } = await system.reportAsOperator({ node });

    assertEquals(status, 404);
    assertEquals(body, v2Problems.unknownNode);
  });
}

const INVALID_REPORTS: ReadonlyArray<
  Readonly<[string, Sent, keyof typeof REPORT_ERRORS]>
> = [
  [
    "a title too long",
    { title: "x".repeat(TITLE_MAXIMUM_LENGTH + 1) },
    "title",
  ],
  ["an empty title", { title: "   " }, "title"],
  [
    "a description too long",
    { description: "x".repeat(DESCRIPTION_MAXIMUM_LENGTH + 1) },
    "description",
  ],
  ["a category outside SQCDP", { category: "maintenance" }, "category"],
];

for (const [what, sent, field] of INVALID_REPORTS) {
  Deno.test(`Given an operator, when they report a deviation with ${what}, then it answers 422 with a readable error`, async () => {
    await using system = await createSystemUnderTest();

    const { status, body } = await system.reportAsOperator(sent);

    assertEquals(status, 422);
    assertEquals(body, v2Problems.invalidReport(REPORT_ERRORS[field]));
  });
}

Deno.test("Given an operator, when they report a deviation with the longest title and description, then it answers 201", async () => {
  await using system = await createSystemUnderTest();

  const { status } = await system.reportAsOperator({
    title: "x".repeat(TITLE_MAXIMUM_LENGTH),
    description: "x".repeat(DESCRIPTION_MAXIMUM_LENGTH),
  });

  assertEquals(status, 201);
});

for (
  const [what, idempotencyKey] of [
    ["no idempotency key", undefined],
    ["an idempotency key that is not a UUID", "report-1"],
  ] as const
) {
  Deno.test(`Given an operator, when they report a deviation with ${what}, then it answers 400`, async () => {
    await using system = await createSystemUnderTest();

    const { status, body } = await system.reportWithIdempotencyKey(
      idempotencyKey,
    );

    assertEquals(status, 400);
    assertEquals(body, v2Problems.missingIdempotencyKey);
  });
}

Deno.test("Given an API key, when its integration client reports a deviation, then it answers 403: no key may report", async () => {
  await using system = await createSystemUnderTest();

  const { status } = await system.reportWithApiKey();

  assertEquals(status, 403);
});

Deno.test("Given no credential, when a deviation is reported, then it answers 401", async () => {
  await using system = await createSystemUnderTest();

  const { status } = await system.reportWithoutCredential();

  assertEquals(status, 401);
});

Deno.test("Given an integration client synced to the end, when an operator reports a deviation, then the next incremental sync collects its ticket", async () => {
  await using system = await createSystemUnderTest();
  const client = await system.givenIntegrationClientSyncedToTheEnd();
  await system.reportAsOperator();

  const collected = await client.continueSync();

  assertEquals(collected, [A_REPORT.title]);
});

Deno.test("Given the zone's last huddle an hour ago, when an operator reports a deviation on their line, then the team lead's next huddle shows it as new", async () => {
  await using system = await createSystemUnderTest();
  await system.givenLastHuddleEnded(Temporal.Duration.from({ hours: 1 }));
  await system.reportAsOperator();

  const newTickets = await system.openHuddleAsTeamLead();

  assertEquals(newTickets, [A_REPORT.title]);
});

Deno.test("Given an operator, when they list the lines to report on, then they get only their own", async () => {
  await using system = await createSystemUnderTest();

  const lines = await system.listLinesAsOperator();

  assertEquals(lines, [LINE]);
});

Deno.test("Given a team lead, when they list the lines to report on, then they get every line of their zone", async () => {
  await using system = await createSystemUnderTest();

  const lines = await system.listLinesAsTeamLead();

  assertEquals(lines, [LINE, OTHER_LINE]);
});

Deno.test("Given an API key, when its integration client lists the lines to report on, then it answers 403", async () => {
  await using system = await createSystemUnderTest();

  const status = await system.listLinesWithApiKey();

  assertEquals(status, 403);
});
