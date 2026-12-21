import { assertEquals } from "@std/assert";
import {
  createSystemUnderTest,
  recordedExchanges,
} from "./v1-contract.system.ts";

Deno.test("Given the recorded tickets, when a v1 client repeats a call through the entry point, then the answer is the same", async (test) => {
  await using system = await createSystemUnderTest();

  for (const { name, request, response } of recordedExchanges) {
    await test.step(name, async () => {
      const answer = await system.replay(request);

      assertEquals<unknown>(answer, response);
    });
  }
});
