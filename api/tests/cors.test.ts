import { assertEquals } from "@std/assert";
import { APP_ORIGIN, createSystemUnderTest } from "./cors.system.ts";

const PREVIEW_ORIGINS = [
  "https://4f2a9c1e-atelio-web.demo-account.workers.dev",
  "https://issue-37-atelio-web.demo-account.workers.dev",
];

const OTHER_ORIGINS = [
  "https://elsewhere.example",
  "http://atelio-web.demo-account.workers.dev",
  "https://atelio-web.demo-account.workers.dev:8443",
  "https://atelio-web-elsewhere.demo-account.workers.dev",
  "https://issue-37-atelio-web.other-account.workers.dev",
  "https://issue-37.atelio-web.demo-account.workers.dev",
  "https://-atelio-web.demo-account.workers.dev",
  "https://atelio-web.demo-account.workers.dev.elsewhere.example",
  "null",
];

Deno.test("Given the app, when it calls v2 from its origin, then v2 lets it read the answer", async () => {
  await using system = await createSystemUnderTest();

  const { status, allowedOrigin } = await system.callV2From(APP_ORIGIN);

  assertEquals({ status, allowedOrigin }, {
    status: 200,
    allowedOrigin: APP_ORIGIN,
  });
});

for (const origin of PREVIEW_ORIGINS) {
  Deno.test(`Given the preview of the app at ${origin}, when it calls v2, then v2 lets it read the answer`, async () => {
    await using system = await createSystemUnderTest();

    const { allowedOrigin } = await system.callV2From(origin);

    assertEquals(allowedOrigin, origin);
  });
}

for (const origin of OTHER_ORIGINS) {
  Deno.test(`Given the origin ${origin}, when a page there calls v2, then v2 does not let it read the answer`, async () => {
    await using system = await createSystemUnderTest();

    const { allowedOrigin } = await system.callV2From(origin);

    assertEquals(allowedOrigin, null);
  });
}

Deno.test("Given the app, when it asks v2 before sending a credential, then v2 accepts the Authorization header", async () => {
  await using system = await createSystemUnderTest();

  const answer = await system.askBeforeSendingACredentialFrom(APP_ORIGIN);

  assertEquals(answer, {
    allowedOrigin: APP_ORIGIN,
    allowedHeaders: "authorization",
  });
});

Deno.test("Given the app, when it asks v2 before acting on a ticket, then v2 accepts the version in If-Match", async () => {
  await using system = await createSystemUnderTest();

  const answer = await system.askBeforeActingOnATicketFrom(APP_ORIGIN);

  assertEquals(answer, {
    allowedOrigin: APP_ORIGIN,
    allowedHeaders: "authorization,content-type,if-match",
  });
});

for (const origin of [APP_ORIGIN, PREVIEW_ORIGINS[0]]) {
  Deno.test(`Given the app at ${origin}, when it asks v2 before reporting a deviation traced from the tap, then v2 accepts its traceparent`, async () => {
    await using system = await createSystemUnderTest();

    const answer = await system.askBeforeReportingWithATraceFrom(origin);

    assertEquals(answer, {
      allowedOrigin: origin,
      allowedHeaders: "authorization,content-type,idempotency-key,traceparent",
    });
  });
}

Deno.test("Given another origin, when a page there asks v2 before sending a credential, then v2 does not allow it", async () => {
  await using system = await createSystemUnderTest();

  const { allowedOrigin } = await system.askBeforeSendingACredentialFrom(
    OTHER_ORIGINS[0],
  );

  assertEquals(allowedOrigin, null);
});
