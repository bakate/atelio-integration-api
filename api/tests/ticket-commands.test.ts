import { assertEquals, assertNotEquals } from "@std/assert";
import { v2Problems } from "../src/problem.ts";
import { ticket as storedTicket } from "../src/schema.ts";
import { COMMAND_PERMISSIONS } from "../src/ticket-command-operations.ts";
import type { TicketCommand, TicketState } from "../src/ticket-commands.ts";
import { createSystemUnderTest } from "./ticket-commands.system.ts";

// Written out from the spec (#34), so that a change to the rules shows here.
const TRANSITIONS = [
  ["reported", "take on", "taken_on"],
  ["taken_on", "resolve", "resolved"],
  ["resolved", "verify, verified", "closed"],
  ["resolved", "verify, refuted", "taken_on"],
] as const satisfies ReadonlyArray<
  readonly [TicketState, TicketCommand, TicketState]
>;

const NOT_ALLOWED = storedTicket.state.enumValues.flatMap((state) =>
  TRANSITIONS
    .filter(([from]) => from !== state)
    .map(([, command]) => [state, command] as const)
);

const STATE_WORDS = {
  reported: "reported",
  taken_on: "taken on",
  resolved: "resolved",
  closed: "closed",
} as const satisfies Record<TicketState, string>;

const COMMAND_WORDS = {
  "take on": "take it on",
  "resolve": "resolve it",
  "verify, verified": "record its effectiveness verification as verified",
  "verify, refuted": "record its effectiveness verification as refuted",
} as const satisfies Record<TicketCommand, string>;

Deno.test("Given a reported ticket the team lead has read, when they take it on, then it is taken on, they are its owner, and it comes back in its new version", async () => {
  await using system = await createSystemUnderTest();
  const ticket = await system.givenTicketRead("reported");

  const { status, etag, body } = await system.teamLead.carryOut({
    command: "take on",
    ticket,
  });

  assertEquals(status, 200);
  assertEquals(body.state, "taken_on");
  assertEquals(body.owner_id, system.teamLead.id);
  assertNotEquals(etag, ticket.etag);
  assertEquals(etag, (await system.teamLead.read(ticket)).etag);
});

for (const [from, command, to] of TRANSITIONS) {
  Deno.test(`Given a ticket ${STATE_WORDS[from]} the team lead has read, when they ${COMMAND_WORDS[command]}, then it becomes ${STATE_WORDS[to]}`, async () => {
    await using system = await createSystemUnderTest();
    const ticket = await system.givenTicketRead(from);

    const { status, body } = await system.teamLead.carryOut({
      command,
      ticket,
    });

    assertEquals(status, 200);
    assertEquals(body.state, to);
    assertEquals((await system.teamLead.read(ticket)).body.state, to);
  });
}

for (const [state, command] of NOT_ALLOWED) {
  Deno.test(`Given a ticket ${STATE_WORDS[state]}, when the team lead asks to ${COMMAND_WORDS[command]}, then it answers 409 with a readable error and changes nothing`, async () => {
    await using system = await createSystemUnderTest();
    const ticket = await system.givenTicketRead(state);

    const { status, body } = await system.teamLead.carryOut({
      command,
      ticket,
    });

    assertEquals(status, 409);
    assertEquals(body, v2Problems.commandNotAllowed(state, command));
    assertEquals((await system.teamLead.read(ticket)).etag, ticket.etag);
  });
}

for (const [from, command] of TRANSITIONS) {
  Deno.test(`Given a ticket ${STATE_WORDS[from]} that a colleague changed since the team lead read it, when the team lead asks to ${COMMAND_WORDS[command]}, then it answers 412 with its current version and keeps the colleague's change`, async () => {
    await using system = await createSystemUnderTest();
    const ticket = await system.givenTicketRead(from);
    const changed = await system.colleague.carryOut({ command, ticket });

    const { status, etag, body } = await system.teamLead.carryOut({
      command,
      ticket,
    });

    assertEquals(status, 412);
    assertEquals(etag, changed.etag);
    assertEquals(body.ticket, changed.body);
    assertEquals((await system.teamLead.read(ticket)).etag, changed.etag);
  });

  Deno.test(`Given a ticket ${STATE_WORDS[from]}, when the team lead asks to ${COMMAND_WORDS[command]} without naming the version they read, then it answers 428 and changes nothing`, async () => {
    await using system = await createSystemUnderTest();
    const ticket = await system.givenTicketRead(from);

    const { status, body } = await system.teamLead.carryOut({
      command,
      ticket,
      ifMatch: null,
    });

    assertEquals(status, 428);
    assertEquals(body, v2Problems.versionRequired);
    assertEquals((await system.teamLead.read(ticket)).etag, ticket.etag);
  });

  Deno.test(`Given a ticket ${STATE_WORDS[from]}, when an operator asks to ${COMMAND_WORDS[command]}, then it answers 403: their role lacks the permission`, async () => {
    await using system = await createSystemUnderTest();
    const ticket = await system.givenTicketRead(from);
    const operator = await system.operator();

    const { status, body } = await operator.carryOut({ command, ticket });

    assertEquals(status, 403);
    assertEquals(
      body,
      v2Problems.missingPermission(
        COMMAND_PERMISSIONS[command],
        "demo session",
      ),
    );
  });

  Deno.test(`Given a ticket ${STATE_WORDS[from]} outside the team lead's zone, when they ask to ${COMMAND_WORDS[command]}, then it answers 404, as on reads`, async () => {
    await using system = await createSystemUnderTest();
    const ticket = await system.givenTicketOutsideTheZone(from);

    const { status, body } = await system.teamLead.carryOut({
      command,
      ticket,
    });

    assertEquals(status, 404);
    assertEquals(body, v2Problems.unknownTicket);
  });

  Deno.test(`Given a ticket ${STATE_WORDS[from]} deleted since the team lead read it, when they ask to ${COMMAND_WORDS[command]}, then it answers 410 with its tombstone, as on reads`, async () => {
    await using system = await createSystemUnderTest();
    const ticket = await system.givenTicketRead(from);
    await system.givenDeletedSinceRead(ticket);

    const { status, body } = await system.teamLead.carryOut({
      command,
      ticket,
    });

    assertEquals(status, 410);
    assertEquals(body, (await system.teamLead.read(ticket)).body);
  });
}

Deno.test("Given a reported ticket, when the team lead takes it on with a version that is no ETag of it, then it answers 412 with its current version", async () => {
  await using system = await createSystemUnderTest();
  const ticket = await system.givenTicketRead("reported");

  const { status, etag } = await system.teamLead.carryOut({
    command: "take on",
    ticket,
    ifMatch: "*",
  });

  assertEquals(status, 412);
  assertEquals(etag, ticket.etag);
});

Deno.test("Given a resolved ticket, when the team lead records a verification without its outcome, then it answers 400 and names the outcomes", async () => {
  await using system = await createSystemUnderTest();
  const ticket = await system.givenTicketRead("resolved");

  const { status, body } = await system.teamLead.verifyWithBody(ticket, {
    outcome: "maybe",
  });

  assertEquals(status, 400);
  assertEquals(body, v2Problems.invalidEffectivenessVerification);
});

Deno.test("Given a reported ticket, when an integration client asks to take it on, then it answers 403: an API key never acts on a ticket", async () => {
  await using system = await createSystemUnderTest();
  const ticket = await system.givenTicketRead("reported");
  const client = await system.integrationClient();

  const { status, body } = await client.carryOut({
    command: "take on",
    ticket,
  });

  assertEquals(status, 403);
  assertEquals(
    body,
    v2Problems.missingPermission(COMMAND_PERMISSIONS["take on"], "API key"),
  );
});
