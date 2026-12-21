import { assert, assertEquals, assertNotEquals } from "@std/assert";
import { createSystemUnderTest } from "./generate-history.system.ts";

const system = createSystemUnderTest();

Deno.test("Given one seed, when the history is generated twice, then both histories are the same", () => {
  const [first, second] = [42, 42].map(system.generateHistory);

  assertEquals(first, second);
});

Deno.test("Given two seeds, when a history is generated from each, then their tickets differ", () => {
  const [first, second] = [1, 2].map(system.generateHistory);

  assertNotEquals(first.tickets, second.tickets);
});

Deno.test("Given a seed, when the history is generated, then one organisation has 2 divisions and 40 sites", () => {
  const hierarchy = system.generateSiteHierarchy(42);

  assertEquals(hierarchy.countAt("organisation"), 1);
  assertEquals(hierarchy.countAt("division"), 2);
  assertEquals(hierarchy.countAt("site"), 40);
});

Deno.test("Given a seed, when the history is generated, then each division has sites, each site zones and each zone lines", () => {
  const hierarchy = system.generateSiteHierarchy(42);

  assertEquals(hierarchy.levelsBeneath("organisation"), ["division"]);
  assertEquals(hierarchy.levelsBeneath("division"), ["site"]);
  assertEquals(hierarchy.levelsBeneath("site"), ["zone"]);
  assertEquals(hierarchy.levelsBeneath("zone"), ["line"]);
  assertEquals(hierarchy.levelsWithNothingBeneath, ["line"]);
});

Deno.test("Given a seed, when the history is generated, then each node is in its parent's branch", () => {
  const hierarchy = system.generateSiteHierarchy(42);

  assertEquals(hierarchy.nodesOutsideTheirParentsBranch, []);
});

Deno.test("Given a seed, when the history is generated, then its tickets were reported over 90 days, on known nodes", () => {
  const tickets = system.generateTickets(42);

  assertEquals(tickets.daysOfReports, 90);
  assertEquals(tickets.onUnknownNodes, []);
});

Deno.test("Given a seed, when the history is generated, then tickets are in every state, and a few of each are deleted", () => {
  const tickets = system.generateTickets(42);

  const everyState = ["closed", "reported", "resolved", "taken_on"];
  assertEquals(tickets.states, everyState);
  assertEquals(tickets.statesWhenDeleted, everyState);
  assert(tickets.deletedShare < 0.1);
});

Deno.test("Given a seed, when the history is generated, then a ticket still reported has not changed since its report", () => {
  const { stillReported } = system.generateTickets(42);

  assert(stillReported.every((it) => it.updatedAt === it.reportedAt));
});

Deno.test("Given a seed, when the history is generated, then a ticket that moved on changed after its report", () => {
  const { movedOn } = system.generateTickets(42);

  assert(movedOn.every((it) => it.updatedAt > it.reportedAt));
});

Deno.test("Given a seed, when the history is generated, then a tombstone last changed when its ticket was deleted", () => {
  const { tombstones } = system.generateTickets(42);

  assert(tombstones.every((it) => it.updatedAt === it.deletedAt));
  assert(tombstones.every((it) => it.updatedAt > it.reportedAt));
});
