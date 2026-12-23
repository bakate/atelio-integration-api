import { assertEquals, assertRejects } from "@std/assert";
import { PRODUCTION_API_KEYS } from "../src/reset-demonstration.ts";
import {
  createSystemUnderTest,
  SECRETS,
} from "./reset-demonstration.system.ts";

Deno.test("Given a shop floor its visitors changed, when the demonstration is reset, then it holds the seed's history again, placed on today", async () => {
  await using system = await createSystemUnderTest();
  await system.givenVisitorsChangedTheShopFloor();

  await system.resetWith(SECRETS);

  assertEquals(await system.readStoredHistory(), system.seededHistory());
});

for (
  const { secret, integrationClient, scopeNodeId, permissions }
    of PRODUCTION_API_KEYS
) {
  Deno.test(`Given the key of ${integrationClient} in ${secret}, when the demonstration is reset, then the same key authenticates again, with its scope and permissions`, async () => {
    await using system = await createSystemUnderTest();
    await system.givenVisitorsChangedTheShopFloor();

    await system.resetWith(SECRETS);

    assertEquals(await system.whoTheKeyAuthenticates(SECRETS[secret]), {
      integrationClient,
      scopeNodeId,
      permissions,
    });
  });

  Deno.test(`Given ${secret} missing, when the demonstration is reset, then it refuses, naming the secret, and leaves the shop floor as it was`, async () => {
    await using system = await createSystemUnderTest();
    await system.givenVisitorsChangedTheShopFloor();
    const { [secret]: _missing, ...others } = SECRETS;

    await assertRejects(() => system.resetWith(others), Error, secret);

    assertEquals(await system.countLiveTickets(), 0);
  });

  Deno.test(`Given ${secret} that is not an API key of Atelio, when the demonstration is reset, then it refuses, naming the secret`, async () => {
    await using system = await createSystemUnderTest();

    await assertRejects(
      () => system.resetWith({ ...SECRETS, [secret]: "not-a-key" }),
      Error,
      secret,
    );
  });
}
