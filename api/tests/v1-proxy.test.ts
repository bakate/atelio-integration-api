import { assertEquals, assertObjectMatch } from "@std/assert";
import { V1_DEPRECATION, v1Problems } from "../src/v1-proxy.ts";
import {
  ANSWER_WITHOUT_BODY,
  createSystemUnderTest,
  DETAILED_ANSWER,
  DETAILED_CALL,
  REDIRECTION,
} from "./v1-proxy.system.ts";

Deno.test("Given v1 behind the entry point, when a v1 client calls it, then v1 receives the same method, path, query, headers and body", async () => {
  await using system = await createSystemUnderTest.v1Answering();

  await system.callV1(DETAILED_CALL);

  assertEquals(system.callsReceivedByV1.length, 1);
  assertObjectMatch(system.callsReceivedByV1[0], DETAILED_CALL);
});

for (
  const [description, answerOfV1] of [
    ["in full", DETAILED_ANSWER],
    ["with a redirection", REDIRECTION],
    ["without a body", ANSWER_WITHOUT_BODY],
  ] as const
) {
  Deno.test(`Given v1 answers ${description}, when a v1 client calls it, then the client gets the same status, headers and body`, async () => {
    await using system = await createSystemUnderTest.v1Answering(answerOfV1);

    const { answer } = await system.callV1();

    assertEquals(answer, answerOfV1);
  });
}

Deno.test("Given v1's host compresses its answers, when a v1 client calls it, then the client can read the answer", async () => {
  await using system = await createSystemUnderTest.v1AnsweringCompressed(
    "Guard rail missing",
  );

  const { answer } = await system.callV1();

  assertEquals(answer, {
    status: 200,
    headers: {},
    body: "Guard rail missing",
  });
});

Deno.test("Given v1 is deprecated, when a v1 client calls it, then it is told since when, until when it is served, and where the migration guide is", async () => {
  await using system = await createSystemUnderTest.v1Answering();

  const { deprecation } = await system.callV1();

  assertEquals(deprecation, V1_DEPRECATION);
});

Deno.test("Given v1 is deprecated, when a v1 client follows the link of an answer, then it reaches the migration guide", async () => {
  await using system = await createSystemUnderTest.v1Answering();

  const title = await system.followDeprecationLink();

  assertEquals(title, "# Migrating from v1 to v2");
});

Deno.test("Given v1 is down, when a v1 client calls it, then it is told that v1 cannot be reached", async () => {
  await using system = await createSystemUnderTest.v1Down();

  const { problem } = await system.callV1();

  assertEquals(problem, v1Problems.unreachable);
});

Deno.test("Given v1 is down, when a v1 client calls it, then it is still told that v1 is deprecated", async () => {
  await using system = await createSystemUnderTest.v1Down();

  const { deprecation } = await system.callV1();

  assertEquals(deprecation, V1_DEPRECATION);
});

Deno.test("Given v1 hangs up halfway through an answer, when a v1 client calls it, then it is told that v1 cannot be reached", async () => {
  await using system = await createSystemUnderTest.v1HangingUpHalfway();

  const { problem } = await system.callV1();

  assertEquals(problem, v1Problems.unreachable);
});

Deno.test("Given v1 is asleep, when a v1 client calls it, then it is told that v1 took too long", async () => {
  await using system = await createSystemUnderTest.v1Asleep();

  const { problem } = await system.callV1();

  assertEquals(problem, v1Problems.timedOut);
});

Deno.test("Given v1 falls silent halfway through an answer, when a v1 client calls it, then it is told that v1 took too long", async () => {
  await using system = await createSystemUnderTest.v1FallingSilentHalfway();

  const { problem } = await system.callV1();

  assertEquals(problem, v1Problems.timedOut);
});

Deno.test("Given v1 behind the entry point, when the entry point starts, then it wakes v1 with a call", async () => {
  await using system = await createSystemUnderTest.v1Answering();

  await system.startEntryPoint();

  assertEquals(system.callsReceivedByV1.length, 1);
});

Deno.test("Given v1 is down, when the entry point starts, then it starts anyway", async () => {
  await using system = await createSystemUnderTest.v1Down();

  await system.startEntryPoint();
});
