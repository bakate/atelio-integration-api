import { assertEquals, assertFalse, assertStringIncludes } from "@std/assert";
import { API_KEY_PERMISSIONS, PERMISSIONS } from "../src/schema.ts";
import { createSystemUnderTest } from "./tickets.system.ts";

Deno.test("Given a ticket on every node, when a key scoped to a division lists tickets, then it sees those of the division, its sites, zones and lines only", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOnEveryNode();
  const key = await system.issueKey({ scope: "Dairy" });

  const { status, nodes } = await system.listTickets(key);

  assertEquals(status, 200);
  assertEquals(nodes, [
    "Dairy",
    "Dairy > Site A",
    "Dairy > Site A > Packaging",
    "Dairy > Site A > Packaging > Line 1",
    "Dairy > Site A > Packaging > Line 2",
    "Dairy > Site B",
  ]);
});

Deno.test("Given a ticket on every node, when a key scoped to the organisation lists tickets, then it sees those of both divisions and of the site without one", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOnEveryNode();
  const key = await system.issueKey({ scope: "Organisation" });

  const { nodes } = await system.listTickets(key);

  assertEquals(nodes, [
    "Bakery",
    "Bakery > Site C",
    "Dairy",
    "Dairy > Site A",
    "Dairy > Site A > Packaging",
    "Dairy > Site A > Packaging > Line 1",
    "Dairy > Site A > Packaging > Line 2",
    "Dairy > Site B",
    "Organisation",
    "Site D",
  ]);
});

Deno.test("Given a reported ticket, when it is listed, then it tells its node, category, title, description, state, owner and times", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOn("Site D");
  const key = await system.issueKey({ scope: "Site D" });

  const { body } = await system.listTickets(key);

  assertEquals(body.data, [{
    id: 22,
    node_id: 22,
    category: "safety",
    title: "Guard rail missing",
    description: "",
    state: "reported",
    owner_id: null,
    reported_at: "2026-09-01T08:00:00Z",
    updated_at: "2026-09-01T08:00:00Z",
  }]);
});

Deno.test("Given no API key, when tickets are listed, then it answers 401", async () => {
  await using system = await createSystemUnderTest();

  const { status } = await system.listTickets();

  assertEquals(status, 401);
});

Deno.test("Given an unknown API key, when it lists tickets, then it answers 401", async () => {
  await using system = await createSystemUnderTest();

  const { status } = await system.listTickets({ key: "atelio_unknown" });

  assertEquals(status, 401);
});

Deno.test("Given a revoked API key, when it lists tickets, then it answers 401", async () => {
  await using system = await createSystemUnderTest();
  const key = await system.issueKey({ scope: "Dairy" });
  await system.revokeKey(key);

  const { status } = await system.listTickets(key);

  assertEquals(status, 401);
});

Deno.test("Given two API keys, one of them revoked, when the other lists tickets, then it still sees them", async () => {
  await using system = await createSystemUnderTest();
  const revoked = await system.issueKey({ scope: "Dairy" });
  const other = await system.issueKey({ scope: "Dairy" });
  await system.revokeKey(revoked);

  const { status } = await system.listTickets(other);

  assertEquals(status, 200);
});

Deno.test("Given an API key without the permission to read tickets, when it lists tickets, then it answers 403 and names the permission", async () => {
  await using system = await createSystemUnderTest();
  const key = await system.issueKeyWithoutPermission("Dairy");

  const { status, body } = await system.listTickets(key);

  assertEquals(status, 403);
  assertStringIncludes(body.detail, "tickets:read");
});

Deno.test("Given a rotated API key, when the new key lists tickets, then it has the permissions and scope of the one it replaces", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOnEveryNode();
  const replaced = await system.issueKey({ scope: "Dairy > Site A" });
  const rotated = await system.rotateKey(replaced);

  const { status, nodes } = await system.listTickets(rotated);

  assertEquals(status, 200);
  assertEquals(nodes, [
    "Dairy > Site A",
    "Dairy > Site A > Packaging",
    "Dairy > Site A > Packaging > Line 1",
    "Dairy > Site A > Packaging > Line 2",
  ]);
});

Deno.test("Given a rotated API key, when the key it replaces lists tickets, then it answers 401", async () => {
  await using system = await createSystemUnderTest();
  const replaced = await system.issueKey({ scope: "Dairy" });
  await system.rotateKey(replaced);

  const { status } = await system.listTickets(replaced);

  assertEquals(status, 401);
});

Deno.test("Given a revoked API key, when it is rotated, then no key replaces it", async () => {
  await using system = await createSystemUnderTest();
  const key = await system.issueKey({ scope: "Dairy" });
  await system.revokeKey(key);

  const rotated = await system.requestRotation(key);

  assertFalse(rotated.succeeded);
});

Deno.test("Given an unknown node, when an API key scoped to it is requested, then none is issued", async () => {
  await using system = await createSystemUnderTest();

  const issued = await system.requestKey("Unknown");

  assertFalse(issued.succeeded);
});

Deno.test("Given an API key issued then rotated, when the stored keys are read, then neither key is there in clear", async () => {
  await using system = await createSystemUnderTest();
  const issued = await system.issueKey({ scope: "Dairy" });
  const rotated = await system.rotateKey(issued);

  const inClear = await system.findKeysStoredInClear([issued, rotated]);

  assertEquals(inClear, []);
});

Deno.test("Given two API keys, one of them rotated, when the other lists tickets, then it still sees them", async () => {
  await using system = await createSystemUnderTest();
  const rotated = await system.issueKey({ scope: "Dairy" });
  const other = await system.issueKey({ scope: "Dairy" });
  await system.rotateKey(rotated);

  const { status } = await system.listTickets(other);

  assertEquals(status, 200);
});

Deno.test("Given an API key without the permission to read tickets, when it is rotated and the new key lists tickets, then it still answers 403", async () => {
  await using system = await createSystemUnderTest();
  const replaced = await system.issueKeyWithoutPermission("Dairy");
  const rotated = await system.rotateKey(replaced);

  const { status } = await system.listTickets(rotated);

  assertEquals(status, 403);
});

Deno.test("Given tickets changed at different times, when they are listed, then the latest changed comes last", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOn("Dairy > Site A", "2026-09-03T08:00:00Z");
  await system.reportTicketOn("Dairy > Site B", "2026-09-02T08:00:00Z");
  const key = await system.issueKey({ scope: "Dairy" });

  const { nodesInOrder } = await system.listTickets(key);

  assertEquals(nodesInOrder, ["Dairy > Site B", "Dairy > Site A"]);
});

Deno.test("Given an unknown permission, when an API key carrying it is requested, then none is issued and the known ones are named", async () => {
  await using system = await createSystemUnderTest();

  const issued = await system.requestKey("Dairy", "tickets:write");

  assertFalse(issued.succeeded);
  assertStringIncludes(issued.message, "Permissions: tickets:read");
});

const apiKeyPermissions = new Set<string>(API_KEY_PERMISSIONS);
const MEMBERS_ONLY_PERMISSIONS = PERMISSIONS.filter((permission) =>
  !apiKeyPermissions.has(permission)
);

for (const permission of MEMBERS_ONLY_PERMISSIONS) {
  Deno.test(`Given the permission ${permission}, which only a member's role gives, when an API key carrying it is requested, then none is issued`, async () => {
    await using system = await createSystemUnderTest();

    const issued = await system.requestKey("Dairy", permission);

    assertFalse(issued.succeeded);
  });
}
