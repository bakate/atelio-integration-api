import { assertEquals, assertExists, assertNotEquals } from "@std/assert";
import { createSystemUnderTest } from "./read-ticket.system.ts";

Deno.test("Given a ticket on a line of a division, when a key scoped to the division reads it, then it returns the ticket with an ETag", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOn("Dairy > Site A > Packaging > Line 1");
  const client = await system.connectClient({ scope: "Dairy" });

  const { status, etag, body } = await client.readTicketOn(
    "Dairy > Site A > Packaging > Line 1",
  );

  assertEquals(status, 200);
  assertExists(etag);
  assertEquals(body, {
    id: 5,
    node_id: 5,
    category: "safety",
    title: "Guard rail missing",
    description: "",
    state: "reported",
    owner_id: null,
    reported_at: "2026-09-01T08:00:00Z",
    updated_at: "2026-09-01T08:00:00Z",
  });
});

Deno.test("Given a ticket in another division, when a key reads it, then it answers 404, exactly as for a ticket that does not exist", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOn("Bakery > Site C");
  const client = await system.connectClient({ scope: "Dairy" });
  const unknown = await client.readTicketOn("Unknown");

  const outsideScope = await client.readTicketOn("Bakery > Site C");

  assertEquals(outsideScope.status, 404);
  assertEquals(outsideScope, unknown);
});

for (
  const [description, identity] of [
    ["is not a number", "abc"],
    ["is larger than any ticket's", "99999999999999999999"],
    ["is another writing of a ticket's", "0x16"],
  ] as const
) {
  Deno.test(`Given an identity that ${description}, when a ticket is read by it, then it answers 404`, async () => {
    await using system = await createSystemUnderTest();
    await system.reportTicketOn("Site D");
    const client = await system.connectClient({ scope: "Organisation" });

    const { status } = await client.readTicketByIdentity(identity);

    assertEquals(status, 404);
  });
}

Deno.test("Given a ticket already read, when it is read again with its ETag, then it answers 304 with the same ETag and no body", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOn("Dairy > Site A");
  const client = await system.connectClient({ scope: "Dairy" });
  const firstRead = await client.readTicketOn("Dairy > Site A");

  const { status, etag, text } = await client.readTicketAgain(
    "Dairy > Site A",
    firstRead,
  );

  assertEquals(status, 304);
  assertEquals(etag, firstRead.etag);
  assertEquals(text, "");
});

Deno.test("Given a ticket taken on since it was read, when it is read again with its old ETag, then it returns the newer version with a new ETag", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOn("Dairy > Site A");
  const client = await system.connectClient({ scope: "Dairy" });
  const firstRead = await client.readTicketOn("Dairy > Site A");
  await system.takeOnTicketOn("Dairy > Site A");

  const { status, etag, body } = await client.readTicketAgain(
    "Dairy > Site A",
    firstRead,
  );

  assertEquals(status, 200);
  assertEquals(body.state, "taken_on");
  assertExists(etag);
  assertNotEquals(etag, firstRead.etag);
});

Deno.test("Given a ticket deleted since it was read, when it is read again with its old ETag, then it answers 410 with its tombstone", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOn("Dairy > Site A");
  const client = await system.connectClient({ scope: "Dairy" });
  const firstRead = await client.readTicketOn("Dairy > Site A");
  await system.deleteTicketOn("Dairy > Site A");

  const { status, body } = await client.readTicketAgain(
    "Dairy > Site A",
    firstRead,
  );

  assertEquals(status, 410);
  assertEquals(Object.keys(body), ["id", "deleted_at"]);
  assertEquals(body.id, 3);
  assertExists(body.deleted_at);
});

Deno.test("Given a ticket deleted in another division, when a key reads it, then it answers 404, exactly as for a ticket that does not exist", async () => {
  await using system = await createSystemUnderTest();
  await system.leaveTombstoneOn("Bakery > Site C");
  const client = await system.connectClient({ scope: "Dairy" });
  const unknown = await client.readTicketOn("Unknown");

  const outsideScope = await client.readTicketOn("Bakery > Site C");

  assertEquals(outsideScope.status, 404);
  assertEquals(outsideScope, unknown);
});
