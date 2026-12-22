import {
  assert,
  assertEquals,
  assertFalse,
  assertStringIncludes,
} from "@std/assert";
import {
  createConcurrentSystemUnderTest,
  createSystemUnderTest,
} from "./sync.system.ts";

Deno.test("Given more tickets than a page holds, all changed at the same time, when a sync is followed to its end, then it returns each of them once", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOn("Dairy");
  await system.reportTicketOn("Dairy > Site A");
  await system.reportTicketOn("Dairy > Site A > Packaging");
  await system.reportTicketOn("Dairy > Site A > Packaging > Line 1");
  await system.reportTicketOn("Dairy > Site B");
  const firstPage = await system.startSync("Dairy");

  const rest = await system.followToEnd(firstPage);

  assertEquals([...firstPage.collected, ...rest.collected], [
    "Dairy: reported",
    "Dairy > Site A: reported",
    "Dairy > Site A > Packaging: reported",
    "Dairy > Site A > Packaging > Line 1: reported",
    "Dairy > Site B: reported",
  ]);
});

Deno.test("Given a sync under way, when a ticket it has not read yet is taken on, then the sync returns it once, in its newer version, and loses no other", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOn("Dairy", "2026-09-01T08:00:00Z");
  await system.reportTicketOn("Dairy > Site A", "2026-09-02T08:00:00Z");
  await system.reportTicketOn("Dairy > Site B", "2026-09-03T08:00:00Z");
  await system.reportTicketOn(
    "Dairy > Site A > Packaging",
    "2026-09-04T08:00:00Z",
  );
  const firstPage = await system.startSync("Dairy");

  await system.takeOnTicketOn("Dairy > Site B");

  const rest = await system.followToEnd(firstPage);
  assertEquals([...firstPage.collected, ...rest.collected], [
    "Dairy: reported",
    "Dairy > Site A: reported",
    "Dairy > Site A > Packaging: reported",
    "Dairy > Site B: taken_on",
  ]);
});

Deno.test("Given a sync under way, when a ticket it has read is taken on, then the sync returns its newer version, and loses or repeats no other", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOn("Dairy", "2026-09-01T08:00:00Z");
  await system.reportTicketOn("Dairy > Site A", "2026-09-02T08:00:00Z");
  await system.reportTicketOn("Dairy > Site B", "2026-09-03T08:00:00Z");
  const firstPage = await system.startSync("Dairy");

  await system.takeOnTicketOn("Dairy");

  const rest = await system.followToEnd(firstPage);
  assertEquals([...firstPage.collected, ...rest.collected], [
    "Dairy: reported",
    "Dairy > Site A: reported",
    "Dairy > Site B: reported",
    "Dairy: taken_on",
  ]);
});

Deno.test("Given a sync under way, when a ticket it has read is deleted, then the sync returns its tombstone, and loses no other ticket", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOn("Dairy", "2026-09-01T08:00:00Z");
  await system.reportTicketOn("Dairy > Site A", "2026-09-02T08:00:00Z");
  await system.reportTicketOn("Dairy > Site B", "2026-09-03T08:00:00Z");
  const firstPage = await system.startSync("Dairy");

  await system.deleteTicketOn("Dairy");

  const rest = await system.followToEnd(firstPage);
  assertEquals([...firstPage.collected, ...rest.collected], [
    "Dairy: reported",
    "Dairy > Site A: reported",
    "Dairy > Site B: reported",
    "Dairy: deleted",
  ]);
});

Deno.test("Given a sync under way, when a ticket it has not read yet is deleted, then the sync returns only its tombstone", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOn("Dairy", "2026-09-01T08:00:00Z");
  await system.reportTicketOn("Dairy > Site A", "2026-09-02T08:00:00Z");
  await system.reportTicketOn("Dairy > Site B", "2026-09-03T08:00:00Z");
  const firstPage = await system.startSync("Dairy");

  await system.deleteTicketOn("Dairy > Site B");

  const rest = await system.followToEnd(firstPage);
  assertEquals(rest.collected, ["Dairy > Site B: deleted"]);
});

Deno.test("Given a change not committed yet and a later one that is, when a sync runs before and after the commit, then it loses neither", async () => {
  await using system = await createConcurrentSystemUnderTest();
  await system.reportTicketOn("Dairy > Site A");
  await system.reportTicketOn("Dairy > Site B");
  const caughtUp = await system.startSync("Dairy");
  const lateChange = await system.takeOnTicketWithoutCommitting(
    "Dairy > Site A",
  );
  await system.takeOnTicketOn("Dairy > Site B");
  const beforeCommit = await system.followToEnd(caughtUp);

  await lateChange.commit();

  const afterCommit = await system.followToEnd(beforeCommit);
  assertEquals([...beforeCommit.collected, ...afterCommit.collected], [
    "Dairy > Site A: taken_on",
    "Dairy > Site B: taken_on",
  ]);
});

Deno.test("Given a sync that ended, when a ticket is taken on, then the next sync, started where it stopped, returns that ticket only", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOn("Dairy > Site A");
  await system.reportTicketOn("Dairy > Site B");
  const ended = await system.startSync("Dairy");
  assertFalse(ended.hasMore);

  await system.takeOnTicketOn("Dairy > Site A");

  const next = await system.followToEnd(ended);
  assertEquals(next.collected, ["Dairy > Site A: taken_on"]);
});

Deno.test("Given a scope without any ticket yet, when one is reported after a sync, then the next sync returns it", async () => {
  await using system = await createSystemUnderTest();
  const empty = await system.startSync("Dairy");
  assertEquals(empty.collected, []);

  await system.reportTicketOn("Dairy > Site A");

  const next = await system.followToEnd(empty);
  assertEquals(next.collected, ["Dairy > Site A: reported"]);
});

Deno.test("Given nothing changed since a sync ended, when the next one runs, then it is empty and says where to start again", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOn("Dairy > Site A");
  const ended = await system.startSync("Dairy");

  const next = await system.continueSync(ended);

  assertEquals(next.collected, []);
  assertFalse(next.hasMore);
  assertEquals(next.cursor, ended.cursor);
});

Deno.test("Given exactly as many tickets as a page holds, when a sync reads it, then it says there is no more", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOn("Dairy > Site A");
  await system.reportTicketOn("Dairy > Site B");

  const page = await system.startSync("Dairy", { limit: "2" });

  assertEquals(page.collected.length, 2);
  assertFalse(page.hasMore);
});

Deno.test("Given a deleted ticket, when a sync reads it, then it is a tombstone that tells its identity and when it was deleted, and nothing else", async () => {
  await using system = await createSystemUnderTest();
  await system.leaveTombstoneOn("Dairy > Site A");

  const { changes: [tombstone] } = await system.startSync("Dairy");

  assertEquals(Object.keys(tombstone).toSorted(), ["deleted_at", "id"]);
  assertEquals(tombstone.id, 3);
  assert(tombstone.deleted_at?.endsWith("Z"));
});

Deno.test("Given a tombstone a sync returned, when the next sync runs, then it does not come back", async () => {
  await using system = await createSystemUnderTest();
  await system.leaveTombstoneOn("Dairy > Site A");
  const ended = await system.startSync("Dairy");
  assertEquals(ended.collected, ["Dairy > Site A: deleted"]);

  const next = await system.continueSync(ended);

  assertEquals(next.collected, []);
});

Deno.test("Given a tombstone in each division, when a key scoped to one of them syncs, then it receives only that division's", async () => {
  await using system = await createSystemUnderTest();
  await system.leaveTombstoneOn("Bakery > Site C");
  await system.leaveTombstoneOn("Dairy > Site A");

  const { collected } = await system.startSync("Dairy");

  assertEquals(collected, ["Dairy > Site A: deleted"]);
});

Deno.test("Given tickets changed before, at and after a time, when a sync starts from it, then it returns those changed after it only", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOn("Dairy", "2026-09-01T08:00:00Z");
  await system.reportTicketOn("Dairy > Site A", "2026-09-02T08:00:00Z");
  await system.reportTicketOn("Dairy > Site B", "2026-09-02T08:00:00.000001Z");

  const { collected } = await system.startSync("Dairy", {
    updated_after: "2026-09-02T10:00:00+02:00",
  });

  assertEquals(collected, ["Dairy > Site B: reported"]);
});

Deno.test("Given a time finer than a ticket's, when a sync starts from it, then it does not lose the ticket changed just after", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOn("Dairy", "2026-09-02T08:00:00.000001Z");

  const { collected } = await system.startSync("Dairy", {
    updated_after: "2026-09-02T08:00:00.000000900Z",
  });

  assertEquals(collected, ["Dairy: reported"]);
});

const CURSORS_TO_CHANGE = {
  "the last page": ["Dairy > Site A"],
  "a page with more to come": ["Dairy", "Dairy > Site A", "Dairy > Site B"],
} as const;

for (const [page, tickets] of Object.entries(CURSORS_TO_CHANGE)) {
  Deno.test(`Given the cursor of ${page}, with any one character changed, when a sync continues from it, then it answers 400 with a readable error`, async () => {
    await using system = await createSystemUnderTest();
    for (const ticket of tickets) await system.reportTicketOn(ticket);
    const firstPage = await system.startSync("Dairy");

    for (const position of firstPage.cursor.split("").keys()) {
      const replacement = firstPage.cursor[position] === "A" ? "B" : "A";
      const cursor = firstPage.cursor.slice(0, position) + replacement +
        firstPage.cursor.slice(position + 1);

      const { status, error } = await system.continueSync({
        ...firstPage,
        cursor,
      });

      assertEquals(status, 400, `character ${position} changed`);
      assertStringIncludes(error, "next_cursor");
    }
  });
}

for (const cursor of ["", "2", "not a cursor", "e30.e30", "."]) {
  Deno.test(`Given the malformed cursor "${cursor}", when a sync continues from it, then it answers 400 with a readable error`, async () => {
    await using system = await createSystemUnderTest();

    const { status, error } = await system.startSync("Dairy", { cursor });

    assertEquals(status, 400);
    assertStringIncludes(error, "next_cursor");
  });
}

Deno.test("Given a cursor from a narrower scope, when a key with a wider one continues from it, then it answers 400 rather than lose the tickets in between", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOn("Dairy > Site A");
  const narrower = await system.startSync("Dairy > Site A");

  const { status, error } = await system.startSync("Dairy", {
    cursor: narrower.cursor,
  });

  assertEquals(status, 400);
  assertStringIncludes(error, "scope");
});

Deno.test("Given a cursor, when a sync is asked to start from a time as well, then it answers 400", async () => {
  await using system = await createSystemUnderTest();
  const page = await system.startSync("Dairy");

  const { status, error } = await system.startSync("Dairy", {
    cursor: page.cursor,
    updated_after: "2026-09-02T08:00:00Z",
  });

  assertEquals(status, 400);
  assertStringIncludes(error, "updated_after");
});

for (
  const updated_after of [
    "yesterday",
    "2026-09-02",
    "2026-09-02T08:00:00",
    "-200000-01-01T00:00:00Z",
    "+200000-01-01T00:00:00Z",
  ]
) {
  Deno.test(`Given the start "${updated_after}", which is no usable time, when a sync starts from it, then it answers 400 and names the parameter`, async () => {
    await using system = await createSystemUnderTest();

    const { status, error } = await system.startSync("Dairy", {
      updated_after,
    });

    assertEquals(status, 400);
    assertStringIncludes(error, "updated_after");
  });
}

for (const limit of ["0", "201", "1.5", "many", ""]) {
  Deno.test(`Given the page size "${limit}", when a sync starts with it, then it answers 400 and names the parameter`, async () => {
    await using system = await createSystemUnderTest();

    const { status, error } = await system.startSync("Dairy", { limit });

    assertEquals(status, 400);
    assertStringIncludes(error, "limit");
  });
}
