import { assertEquals } from "@std/assert";
import { generateHistory } from "../src/generate-history.ts";

Deno.test("Given one seed, when the history is generated twice, then both histories are the same", () => {
  assertEquals(generateHistory(42), generateHistory(42));
});
