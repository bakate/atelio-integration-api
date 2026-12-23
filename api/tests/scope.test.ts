import { assertEquals } from "@std/assert";
import { createSystemUnderTest } from "./scope.system.ts";
import type { NodeName } from "./site-hierarchy.ts";

type Scenario = Readonly<{
  level: string;
  scope: NodeName;
  branch: ReadonlyArray<NodeName>;
}>;

const SCENARIOS: ReadonlyArray<Scenario> = [
  {
    level: "a division",
    scope: "Dairy",
    branch: [
      "Dairy",
      "Dairy > Site A",
      "Dairy > Site A > Packaging",
      "Dairy > Site A > Packaging > Line 1",
      "Dairy > Site A > Packaging > Line 2",
      "Dairy > Site B",
    ],
  },
  {
    level: "a site",
    scope: "Dairy > Site A",
    branch: [
      "Dairy > Site A",
      "Dairy > Site A > Packaging",
      "Dairy > Site A > Packaging > Line 1",
      "Dairy > Site A > Packaging > Line 2",
    ],
  },
  {
    level: "a zone",
    scope: "Dairy > Site A > Packaging",
    branch: [
      "Dairy > Site A > Packaging",
      "Dairy > Site A > Packaging > Line 1",
      "Dairy > Site A > Packaging > Line 2",
    ],
  },
  {
    level: "a line",
    scope: "Dairy > Site A > Packaging > Line 1",
    branch: ["Dairy > Site A > Packaging > Line 1"],
  },
  {
    level: "a site without a division",
    scope: "Site D",
    branch: ["Site D"],
  },
];

for (const { level, scope, branch } of SCENARIOS) {
  Deno.test(`Given a ticket on every node, when a scope on ${level} is selected, then it holds exactly the tickets of its branch`, async () => {
    await using system = await createSystemUnderTest();
    await system.reportTicketOnEveryNode();

    const selected = await system.selectScope(scope);

    assertEquals(selected, branch);
  });
}

Deno.test("Given a tombstone in each division, when a scope on one division is selected, then it holds only that division's", async () => {
  await using system = await createSystemUnderTest();
  await system.leaveTombstoneOn("Dairy > Site A");
  await system.leaveTombstoneOn("Bakery > Site C");

  const selected = await system.selectScope("Dairy");

  assertEquals(selected, ["Dairy > Site A"]);
});

Deno.test("Given a ticket on every node, when a scope on an unknown node is selected, then it is empty", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOnEveryNode();

  const selected = await system.selectScope("Unknown");

  assertEquals(selected, []);
});
