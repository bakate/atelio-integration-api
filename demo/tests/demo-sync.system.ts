import { startEntryPoint } from "@atelio/api/testing/v1";
import { type DemoReport, runDemoSync } from "../src/demo-sync.ts";

const ORGANISATION_TOKEN = "demo-token";

/** The entry point with the real v1 behind it, both on a database of their own. */
export const createSystemUnderTest = async () => {
  // The generated organisation is node 1.
  const entryPoint = await startEntryPoint({
    organisationTokens: `1=${ORGANISATION_TOKEN}`,
  });

  return {
    runDemoSync: (seed: number): Promise<DemoReport> =>
      runDemoSync(entryPoint.database, {
        entryPoint: entryPoint.url,
        organisationToken: ORGANISATION_TOKEN,
        seed,
      }),
    [Symbol.asyncDispose]: () => entryPoint[Symbol.asyncDispose](),
  };
};
