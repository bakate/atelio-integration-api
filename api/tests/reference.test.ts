import { assert, assertArrayIncludes, assertEquals } from "@std/assert";
import type { Permission } from "../src/scope.ts";
import { HUDDLES_RUN } from "../src/huddles.ts";
import { DESCRIPTION_PATH } from "../src/reference.ts";
import { SYNC_REQUEST_ERRORS } from "../src/ticket-sync.ts";
import { createSystemUnderTest } from "./reference.system.ts";

Deno.test("Given the entry point, when a new integrator opens the reference without an API key, then it gets an interactive page that reads the description of v2", async () => {
  await using system = await createSystemUnderTest();

  const { status, contentType, html } = await system.openReference();

  assertEquals(status, 200);
  assert(contentType?.startsWith("text/html"), `served as ${contentType}`);
  assert(html.includes(DESCRIPTION_PATH), "the page reads the description");
});

Deno.test("Given the description of v2, when an integration client reads it, then each operation documents every status it answers", async () => {
  await using system = await createSystemUnderTest();

  const statuses = await system.readDocumentedStatuses();

  assertEquals(statuses, {
    "GET /v2/tickets": ["200", "400", "401", "403"],
    "GET /v2/tickets/{id}": ["200", "304", "401", "403", "404", "410"],
    "GET /v2/members": ["200"],
    "POST /v2/demo-sessions": ["201", "400", "404"],
    "GET /v2/me": ["200", "401", "403"],
    "GET /v2/huddles/current": ["200", "401", "403"],
    "POST /v2/huddles/current/end": ["200", "201", "400", "401", "403"],
  });
});

Deno.test("Given the description of v2, when a client reads it, then each ticket operation asks for tickets:read, from an API key or a demo session, and each huddle operation for huddles:run, from a demo session", async () => {
  await using system = await createSystemUnderTest();

  const { schemes, byOperation } = await system.readDocumentedSecurity();

  assertEquals(schemes, {
    apiKey: { type: "http", scheme: "bearer" },
    demoSession: { type: "http", scheme: "Member" },
  });
  const ticketsRead: Permission = "tickets:read";
  assertEquals(byOperation, {
    "GET /v2/tickets": [{ apiKey: [ticketsRead] }, {
      demoSession: [ticketsRead],
    }],
    "GET /v2/tickets/{id}": [{ apiKey: [ticketsRead] }, {
      demoSession: [ticketsRead],
    }],
    "GET /v2/members": [],
    "POST /v2/demo-sessions": [],
    "GET /v2/me": [{ demoSession: [] }],
    "GET /v2/huddles/current": [{ demoSession: [HUDDLES_RUN] }],
    "POST /v2/huddles/current/end": [{ demoSession: [HUDDLES_RUN] }],
  });
});

Deno.test("Given the description of v2, when an integration client reads it, then it documents every reason a sync request is refused", async () => {
  await using system = await createSystemUnderTest();

  const refusals = await system.readDocumentedSyncRefusals();

  assertEquals(refusals, Object.values(SYNC_REQUEST_ERRORS));
});

Deno.test("Given the description of v2, when an integration client reads it, then it describes tickets, tombstones, the sync page and its cursor, and problems", async () => {
  await using system = await createSystemUnderTest();

  const schemas = await system.readDocumentedSchemas();

  assertArrayIncludes(schemas, ["Ticket", "Tombstone", "SyncPage", "Problem"]);
});

Deno.test("Given the description of v2, when a client reads it, then every schema an operation refers to is described", async () => {
  await using system = await createSystemUnderTest();

  const undescribed = await system.readUndescribedSchemas();

  assertEquals(undescribed, []);
});
