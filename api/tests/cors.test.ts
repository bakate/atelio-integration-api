import { assertEquals } from "@std/assert";
import { APP_ORIGIN, createSystemUnderTest } from "./cors.system.ts";

const PREVIEW_ORIGINS = [
  "https://4f2a9c1e.atelio-web.pages.dev",
  "https://issue-37.atelio-web.pages.dev",
];

const OTHER_ORIGINS = [
  "https://elsewhere.example",
  "http://atelio-web.pages.dev",
  "https://atelio-web.pages.dev:8443",
  "https://other-atelio-web.pages.dev",
  "https://atelio-web.pages.dev.elsewhere.example",
  "https://a.b.atelio-web.pages.dev",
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

Deno.test("Given another origin, when a page there asks v2 before sending a credential, then v2 does not allow it", async () => {
  await using system = await createSystemUnderTest();

  const { allowedOrigin } = await system.askBeforeSendingACredentialFrom(
    OTHER_ORIGINS[0],
  );

  assertEquals(allowedOrigin, null);
});
