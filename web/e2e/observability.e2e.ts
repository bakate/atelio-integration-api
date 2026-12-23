import { expect, test } from "@playwright/test";
import { createSystemUnderTest } from "./observability.system.ts";
import { RELEASE } from "./observability.ts";

const aTitleNoOtherScenarioUses = () =>
  `Oil leak under press ${crypto.randomUUID().slice(0, 8)}`;

test("Given an operator, when they report a deviation, then v2 receives the trace of the app's span, Honeycomb receives that span, and nothing they typed", async ({
  page,
}) => {
  const system = await createSystemUnderTest(page);
  const title = aTitleNoOtherScenarioUses();
  await system.openTheAppAsAnOperator();
  await system.writeReport(title);

  await system.sendAndSeeItRecorded();

  await expect
    .poll(system.tracesOfReportsSentToHoneycomb)
    .toEqual(system.traceparentsOfReports());
  expect(system.traceparentsOfReports()).toHaveLength(1);
  expect(system.everythingSentToHoneycomb()).not.toContain(title);
});

test("Given an operator writing a report, when the app hits an error, then Sentry receives it with the release, as a preview, and nothing they typed", async ({
  page,
}) => {
  const system = await createSystemUnderTest(page);
  const title = aTitleNoOtherScenarioUses();
  await system.openTheAppAsAnOperator();
  await system.writeReport(title);

  await system.throwAnErrorInTheApp("The shop floor tripped");

  await expect.poll(system.errorsReportedToSentry).toEqual([
    expect.objectContaining({
      release: RELEASE,
      environment: "preview",
      exception: {
        values: [expect.objectContaining({ value: "The shop floor tripped" })],
      },
    }),
  ]);
  expect(system.everythingSentToSentry()).not.toContain(title);
});
