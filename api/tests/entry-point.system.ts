import { createApp } from "../src/app.ts";
import { openTestDatabase } from "./test-database.ts";
import { TEST_SETTINGS } from "./settings.ts";

export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
  const app = createApp(testDatabase.database, TEST_SETTINGS);

  return {
    callUnknownPath: async (): Promise<number> =>
      (await app.request("/unknown")).status,
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
