import { assertEquals } from "@std/assert";
import { app } from "../src/app.ts";

Deno.test("Given the entry point, when an integration client calls an unknown path, then it answers 404", async () => {
  const response = await app.request("/unknown");

  assertEquals(response.status, 404);
});
