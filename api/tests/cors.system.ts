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

  const askBefore = async (
    { origin, method, headers, path = "/v2/tickets" }: Readonly<
      { origin: string; method: string; headers: string; path?: string }
    >,
  ) => {
    const answer = await app.request(path, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": method,
        "Access-Control-Request-Headers": headers,
      },
    });
    return {
      allowedOrigin: answer.headers.get("Access-Control-Allow-Origin"),
      allowedHeaders: answer.headers.get("Access-Control-Allow-Headers"),
    };
  };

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
    askBeforeSendingACredentialFrom: (origin: string) =>
      askBefore({ origin, method: "GET", headers: "authorization" }),
    askBeforeActingOnATicketFrom: (origin: string) =>
      askBefore({
        origin,
        method: "POST",
        headers: "authorization,content-type,if-match",
        path: "/v2/tickets/1/take-on",
      }),
    askBeforeReportingWithATraceFrom: (origin: string) =>
      askBefore({
        origin,
        method: "POST",
        headers: "authorization,content-type,idempotency-key,traceparent",
      }),
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
