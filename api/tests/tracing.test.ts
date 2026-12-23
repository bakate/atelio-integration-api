import {
  assert,
  assertEquals,
  assertExists,
  assertFalse,
  assertGreaterOrEqual,
  assertLess,
} from "@std/assert";
import { DATABASE_SYSTEM } from "../src/tracing.ts";
import { createSystemUnderTest } from "./tracing.system.ts";

const PAUSE_MILLISECONDS = 150;

Deno.test("Given an API key of an integration client, when it syncs on v2, then the trace tells v2, the route and the integration client, and never the key", async () => {
  await using system = await createSystemUnderTest();
  const client = await system.connectClient("Dairy BI");

  const { traces: [trace] } = await system.syncToEnd({
    client,
    pauseMilliseconds: 0,
  });

  assertEquals(trace.name, "GET /v2/tickets");
  assertEquals(trace.apiVersion, "v2");
  assertEquals(trace.route, "/v2/tickets");
  assertEquals(trace.integrationClient, "Dairy BI");
  assertFalse(trace.values.some((value) => value.includes(client.key)));
});

Deno.test("Given an unknown API key, when it syncs on v2, then the trace tells v2 and no integration client", async () => {
  await using system = await createSystemUnderTest();

  const trace = await system.syncWithUnknownKey();

  assertEquals(trace.apiVersion, "v2");
  assertEquals(trace.integrationClient, undefined);
});

Deno.test("Given v1 is down, when a v1 client calls it with its organisation token, then the trace tells v1 and the proxied route, and never the token", async () => {
  await using system = await createSystemUnderTest();

  const trace = await system.callDownV1();

  assertEquals(trace.name, "GET /v1/*");
  assertEquals(trace.apiVersion, "v1");
  assertEquals(trace.route, "/v1/*");
  assertFalse(
    trace.values.some((value) => value.includes(system.organisationToken)),
  );
});

Deno.test("Given a sync over several pages, a moment apart, when it reaches its last page, then only that page's trace tells the sync's duration, counted from its first page", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTwoTickets();
  const client = await system.connectClient("Dairy BI");

  const { traces } = await system.syncToEnd({
    client,
    pauseMilliseconds: PAUSE_MILLISECONDS,
  });

  assertEquals(traces.length, 2);
  assert(
    traces.slice(0, -1).every((trace) =>
      trace.syncDurationMilliseconds === undefined
    ),
  );
  const duration = traces.at(-1)?.syncDurationMilliseconds;
  assertExists(duration);
  assertGreaterOrEqual(Number(duration), PAUSE_MILLISECONDS);
});

Deno.test("Given a sync that ended a while ago, when the next one starts from its cursor, then its duration counts from its own first page", async () => {
  await using system = await createSystemUnderTest();
  const client = await system.connectClient("Dairy BI");
  const ended = await system.syncToEnd({ client, pauseMilliseconds: 0 });
  await system.pause(PAUSE_MILLISECONDS);

  const { traces: [trace] } = await system.syncToEnd({
    client,
    cursor: ended.cursor,
    pauseMilliseconds: 0,
  });

  assertExists(trace.syncDurationMilliseconds);
  assertLess(Number(trace.syncDurationMilliseconds), PAUSE_MILLISECONDS);
});

Deno.test("Given an operator, when they report a deviation, then the trace of the report holds PostgreSQL's span, inside the request's", async () => {
  await using system = await createSystemUnderTest();
  const operator = await system.operator();

  const innerSpans = await system.reportADeviation(operator);

  assertEquals(
    innerSpans.map(({ databaseSystem }) => databaseSystem),
    [DATABASE_SYSTEM],
  );
});

Deno.test("Given a ticket reported a while ago, when the team lead takes it on, then the trace tells the time from reported to taken on, and holds PostgreSQL's span", async () => {
  await using system = await createSystemUnderTest();
  await system.givenTicketReportedOnTheLine();
  const teamLead = await system.teamLead();

  const { trace, innerSpans, reportedToTakenOn } = await system
    .takeOnTheTicketOfTheLine(teamLead);

  assertEquals(trace.reportedToTakenOnMilliseconds, reportedToTakenOn);
  assertEquals(
    innerSpans.map(({ databaseSystem }) => databaseSystem),
    [DATABASE_SYSTEM],
  );
});
