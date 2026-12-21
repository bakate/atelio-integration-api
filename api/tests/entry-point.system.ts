import { createApp } from "../src/app.ts";
import { openTestDatabase } from "./test-database.ts";
import { V1_DOWN } from "./v1-service.ts";

export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
  const app = createApp(testDatabase.database, V1_DOWN);

  return {
    callUnknownPath: async (): Promise<number> =>
      (await app.request("/unknown")).status,
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
