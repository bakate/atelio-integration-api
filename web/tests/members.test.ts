import { expect, test } from "vitest";
import { createSystemUnderTest } from "./members.system.ts";

test("Given a team lead whose session is slow to open, when a visitor picks them then an operator, then the visitor acts as the operator, whichever session answers last", async () => {
  using system = createSystemUnderTest();
  system.givenOpeningASessionTakes("team lead", 2);
  await system.givenTheAppOpened();

  await system.pickOneThenTheOther("team lead", "operator");

  expect(system.actingMember()).toContain(system.nameOf("operator"));
  expect(system.actingMember()).not.toContain(system.nameOf("team lead"));
});
