import { assertEquals } from "@std/assert";
import { createSystemUnderTest } from "./entry-point.system.ts";

Deno.test("Given the entry point, when an integration client calls an unknown path, then it answers 404", async () => {
  await using system = await createSystemUnderTest();

  const status = await system.callUnknownPath();

  assertEquals(status, 404);
});
