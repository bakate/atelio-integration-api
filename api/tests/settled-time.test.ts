import { assertEquals, assertStringIncludes } from "@std/assert";
import {
  createSystemUnderTest,
  type PrivilegesToWriteTickets,
} from "./settled-time.system.ts";

const PRIVILEGES: ReadonlyArray<PrivilegesToWriteTickets> = [
  "granted on tickets",
  "granted on every table, as on Neon",
];

for (const privileges of PRIVILEGES) {
  Deno.test(`Given v1 writes tickets with another PostgreSQL role, with privileges ${privileges}, when v2 starts with a role that cannot see its transactions, then v2 refuses to start and names the role`, async () => {
    await using system = await createSystemUnderTest();
    await system.givenV1WritesTicketsAs("v1_service", privileges);

    const refusal = await system.startV2As("v2_service");

    assertStringIncludes(refusal ?? "", "v1_service");
    assertStringIncludes(
      refusal ?? "",
      "GRANT pg_read_all_stats TO v2_service",
    );
  });
}

Deno.test("Given v1 writes tickets with a PostgreSQL role, when v2 starts with the same role, then it starts", async () => {
  await using system = await createSystemUnderTest();
  await system.givenV1WritesTicketsAs("v2_service", "granted on tickets");

  const refusal = await system.startV2As("v2_service");

  assertEquals(refusal, undefined);
});

Deno.test("Given v1 writes tickets with another PostgreSQL role, when v2 starts with a role granted pg_read_all_stats, then it starts", async () => {
  await using system = await createSystemUnderTest();
  await system.givenV1WritesTicketsAs("v1_service", "granted on tickets");
  await system.givenRoleCanReadAllStatistics("v2_service");

  const refusal = await system.startV2As("v2_service");

  assertEquals(refusal, undefined);
});
