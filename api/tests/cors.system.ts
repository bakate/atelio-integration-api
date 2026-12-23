import { createApp } from "../src/app.ts";
import { DESCRIPTION_PATH } from "../src/reference.ts";
import { openTestDatabase } from "./test-database.ts";
import { TEST_SETTINGS } from "./settings.ts";

export const APP_ORIGIN = "https://atelio-web.demo-account.workers.dev";

export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
  const app = createApp(testDatabase.database, {
    ...TEST_SETTINGS,
    appOrigin: APP_ORIGIN,
  });

  return {
    callV2From: async (origin: string) => {
      const answer = await app.request(DESCRIPTION_PATH, {
        headers: { Origin: origin },
      });
      await answer.body?.cancel();
      return {
        status: answer.status,
        allowedOrigin: answer.headers.get("Access-Control-Allow-Origin"),
      };
    },
    askBeforeSendingACredentialFrom: async (origin: string) => {
      const answer = await app.request("/v2/tickets", {
        method: "OPTIONS",
        headers: {
          Origin: origin,
          "Access-Control-Request-Method": "GET",
          "Access-Control-Request-Headers": "authorization",
        },
      });
      return {
        allowedOrigin: answer.headers.get("Access-Control-Allow-Origin"),
        allowedHeaders: answer.headers.get("Access-Control-Allow-Headers"),
      };
    },
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
