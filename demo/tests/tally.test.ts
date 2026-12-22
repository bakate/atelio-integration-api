import { assertEquals } from "@std/assert";
import { createSystemUnderTest } from "./tally.system.ts";

Deno.test("Given a sync that returned a ticket in two versions, when it is tallied, then the ticket is not a duplicated ticket", () => {
  const system = createSystemUnderTest();
  system.ticketExists(1);
  system.syncReturnsTicket(1, "2026-09-01T08:00:00Z");
  system.syncReturnsTicket(1, "2026-09-02T08:00:00Z");

  const { duplicated } = system.tally();

  assertEquals(duplicated, 0);
});

Deno.test("Given a sync that returned a ticket twice in the same version, when it is tallied, then it is one duplicated ticket", () => {
  const system = createSystemUnderTest();
  system.ticketExists(1);
  system.syncReturnsTicket(1, "2026-09-01T08:00:00Z");
  system.syncReturnsTicket(1, "2026-09-01T08:00:00Z");
  system.syncReturnsTicket(1, "2026-09-01T08:00:00Z");

  const { duplicated } = system.tally();

  assertEquals(duplicated, 1);
});

Deno.test("Given a ticket of the division that the sync never returned, when it is tallied, then it is a lost ticket", () => {
  const system = createSystemUnderTest();
  system.ticketExists(1);
  system.ticketExists(2);
  system.syncReturnsTicket(1, "2026-09-01T08:00:00Z");

  const { lost } = system.tally();

  assertEquals(lost, 1);
});

Deno.test("Given a deleted ticket that the sync returned but never as a tombstone, when it is tallied, then it is a ghost ticket", () => {
  const system = createSystemUnderTest();
  system.ticketWasDeleted(1);
  system.syncReturnsTicket(1, "2026-09-01T08:00:00Z");

  const { ghost } = system.tally();

  assertEquals(ghost, 1);
});

Deno.test("Given a deleted ticket whose tombstone the sync returned after it, when it is tallied, then it is no ghost ticket", () => {
  const system = createSystemUnderTest();
  system.ticketWasDeleted(1);
  system.syncReturnsTicket(1, "2026-09-01T08:00:00Z");
  system.syncReturnsTombstone(1, "2026-09-02T08:00:00Z");

  const { ghost } = system.tally();

  assertEquals(ghost, 0);
});
