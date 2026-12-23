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

Deno.test("Given a seed, when the history is generated, then each zone has one team lead and each line 2 or 3 operators", () => {
  const members = system.generateMembers(42);

  assertEquals(members.teamLeadsPerZone, ["1"]);
  assertEquals(members.operatorsPerLine, ["2", "3"]);
});

Deno.test("Given a seed, when the history is generated, then team leads are attached to zones and operators to lines, each with a name", () => {
  const members = system.generateMembers(42);

  assertEquals(members.levelsByRole, {
    operator: ["line"],
    team_lead: ["zone"],
  });
  assertEquals(members.withoutName, []);
});

Deno.test("Given a seed, when the history is generated, then every ticket taken on, resolved or closed has an owner, a team lead of its branch, and no reported one has", () => {
  const ownership = system.generateOwnership(42);

  assertEquals(ownership.statesWithoutOwner, ["reported"]);
  assertEquals(ownership.ownersNotTeamLeadsOfTheirBranch, []);
});

Deno.test("Given a seed, when the history is generated, then every zone held one huddle, run by its team lead the day before the history's today at 08:30", () => {
  const huddles = system.generateHuddles(42);

  assertEquals(huddles.zonesWithoutHuddle, 0);
  assertEquals(huddles.huddlesPerZone, 1);
  assertEquals(huddles.endedAt, ["2026-12-19T08:30:00.000Z"]);
  assertEquals(huddles.notRunByTheirTeamLead, []);
  assertEquals(huddles.reachedAfterTheirEnd, []);
});

Deno.test("Given a seed, when its history is placed on a day, then its huddles ended the day before at 08:30", () => {
  const huddles = system.huddlesOfHistoryPlacedOn(42, "2027-03-01");

  assertEquals(huddles.endedAt, ["2027-02-28T08:30:00.000Z"]);
});

// The history of milestone 1, on which demo-sync counts 23, 7 and 10 lost, duplicated and ghost
// tickets on v1: any draw added before the last ticket's would change it.
const MILESTONE_1_FINGERPRINT =
  "0b04ec68e9e9d91a46024c056f4e47459eeac6060425c543bf8690c88bf0128d";

Deno.test("Given the seed of the demonstration, when the history is generated, then its site hierarchy and tickets are those of milestone 1", async () => {
  const fingerprint = await system.fingerprintSiteHierarchyAndTickets(42);

  assertEquals(fingerprint, MILESTONE_1_FINGERPRINT);
});
