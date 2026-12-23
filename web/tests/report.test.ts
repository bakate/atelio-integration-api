import { expect, test } from "vitest";
import { createSystemUnderTest } from "./report.system.ts";

test("Given a report sent with a double tap whose second answer comes late, when the operator starts the next report in between, then the late answer leaves it as typed", async () => {
  using system = createSystemUnderTest();
  system.givenReportsAnsweredAfter(1, 3);
  await system.givenTheOperatorActing();
  await system.sendWithADoubleTap("Guard rail missing");
  await system.waitSeconds(1);
  await system.writeReport("Seal not airtight");

  await system.waitSeconds(2);

  expect(system.titleTyped()).toBe("Seal not airtight");
  expect(system.sending()).toBe(system.recordedMessage("Guard rail missing"));
});

test("Given a demo session that ended, when the operator sends a report, then the form tells them to pick their member again", async () => {
  using system = createSystemUnderTest();
  system.givenTheDemoSessionEnded();
  await system.givenTheOperatorActing();
  await system.writeReport("Guard rail missing");

  await system.send();

  expect(system.sending()).toBe(system.sessionEndedMessage());
});
