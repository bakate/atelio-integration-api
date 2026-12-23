import { assert, assertArrayIncludes, assertEquals } from "@std/assert";
import type { Permission } from "../src/scope.ts";
import { HUDDLES_RUN } from "../src/huddles.ts";
import { DESCRIPTION_PATH } from "../src/reference.ts";
import { COMMAND_PERMISSIONS } from "../src/ticket-command-operations.ts";
import { TICKETS_REPORT } from "../src/reports.ts";
import { SYNC_REQUEST_ERRORS } from "../src/ticket-sync.ts";
import { createSystemUnderTest } from "./reference.system.ts";

Deno.test("Given the entry point, when a new integrator opens the reference without an API key, then it gets an interactive page that reads the description of v2", async () => {
  await using system = await createSystemUnderTest();

  const { status, contentType, html } = await system.openReference();

  assertEquals(status, 200);
  assert(contentType?.startsWith("text/html"), `served as ${contentType}`);
  assert(html.includes(DESCRIPTION_PATH), "the page reads the description");
});

const COMMAND_STATUSES = [
  "200",
  "401",
  "403",
  "404",
  "409",
  "410",
  "412",
  "428",
  "429",
];

Deno.test("Given the description of v2, when an integration client reads it, then each operation documents every status it answers", async () => {
  await using system = await createSystemUnderTest();

  const statuses = await system.readDocumentedStatuses();

  assertEquals(statuses, {
    "GET /v2/tickets": ["200", "400", "401", "403"],
    "POST /v2/tickets": [
      "200",
      "201",
      "400",
      "401",
      "403",
      "404",
      "410",
      "422",
      "429",
    ],
    "GET /v2/tickets/{id}": ["200", "304", "401", "403", "404", "410"],
    "GET /v2/lines": ["200", "401", "403"],
    "GET /v2/members": ["200"],
    "POST /v2/demo-sessions": ["201", "400", "404", "429"],
    "GET /v2/me": ["200", "401", "403"],
    "GET /v2/huddles/current": ["200", "401", "403"],
    "POST /v2/huddles/current/end": [
      "200",
      "201",
      "400",
      "401",
      "403",
      "429",
    ],
    "POST /v2/tickets/{id}/take-on": COMMAND_STATUSES,
    "POST /v2/tickets/{id}/resolve": COMMAND_STATUSES,
    "POST /v2/tickets/{id}/effectiveness-verification": [
      "200",
      "400",
      "401",
      "403",
      "404",
      "409",
      "410",
      "412",
      "428",
      "429",
    ],
  });
});

Deno.test("Given the description of v2, when a client reads it, then each read of tickets asks for tickets:read, from an API key or a demo session, each huddle operation for huddles:run, and each command and report its own permission, from a demo session", async () => {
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
    "POST /v2/tickets": [{ demoSession: [TICKETS_REPORT] }],
    "GET /v2/tickets/{id}": [{ apiKey: [ticketsRead] }, {
      demoSession: [ticketsRead],
    }],
    "GET /v2/lines": [{ demoSession: [TICKETS_REPORT] }],
    "GET /v2/members": [],
    "POST /v2/demo-sessions": [],
    "GET /v2/me": [{ demoSession: [] }],
    "GET /v2/huddles/current": [{ demoSession: [HUDDLES_RUN] }],
    "POST /v2/huddles/current/end": [{ demoSession: [HUDDLES_RUN] }],
    "POST /v2/tickets/{id}/take-on": [{
      demoSession: [COMMAND_PERMISSIONS["take on"]],
    }],
    "POST /v2/tickets/{id}/resolve": [{
      demoSession: [COMMAND_PERMISSIONS["resolve"]],
    }],
    "POST /v2/tickets/{id}/effectiveness-verification": [{
      demoSession: [COMMAND_PERMISSIONS["verify, verified"]],
    }],
  });
});

Deno.test("Given the description of v2, when an integration client reads it, then it documents every reason a sync request is refused", async () => {
  await using system = await createSystemUnderTest();

  const refusals = await system.readDocumentedSyncRefusals();

  assertEquals(refusals, Object.values(SYNC_REQUEST_ERRORS));
});

Deno.test("Given the description of v2, when an integration client reads it, then it describes tickets, tombstones, the sync page and its cursor, problems, and the changed ticket of a refused command", async () => {
  await using system = await createSystemUnderTest();

  const schemas = await system.readDocumentedSchemas();

  assertArrayIncludes(schemas, [
    "Ticket",
    "Tombstone",
    "SyncPage",
    "Problem",
    "TicketChanged",
    "EffectivenessVerification",
  ]);
});

Deno.test("Given the description of v2, when a client reads it, then every schema an operation refers to is described", async () => {
  await using system = await createSystemUnderTest();

  const undescribed = await system.readUndescribedSchemas();

  assertEquals(undescribed, []);
});
