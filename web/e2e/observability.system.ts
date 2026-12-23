import type { Page, Request } from "@playwright/test";
import { z } from "zod";
import { LOCAL_ENTRY_POINT_URL } from "../src/local.ts";
import { toTraceparent } from "../src/entry-point/trace-context.ts";
import { HONEYCOMB_STAND_IN, SENTRY_STAND_IN } from "./observability.ts";
import { createSystemUnderTest as createReporting } from "./report.system.ts";

const ExportedSpans = z.object({
  resourceSpans: z.array(
    z.object({
      scopeSpans: z.array(
        z.object({
          spans: z.array(
            z.object({
              traceId: z.string(),
              spanId: z.string(),
              name: z.string(),
            }),
          ),
        }),
      ),
    }),
  ),
});

const SentryEvent = z.object({
  release: z.string().optional(),
  environment: z.string().optional(),
  exception: z.object({
    values: z.array(z.object({ value: z.string() })),
  }),
});

type Sent = Readonly<{ body: string }>;

const REPORTS_TO_V2 = `${LOCAL_ENTRY_POINT_URL}/v2/tickets`;

// An envelope is lines of JSON: a header, then each item's header followed by its payload.
const readEvents = (envelope: string) => {
  const lines = envelope.split("\n").filter((line) => line.length > 0);
  return lines.flatMap((line, index) => {
    const header = z.object({ type: z.string() }).safeParse(JSON.parse(line));
    const payload = lines[index + 1];
    return header.success && header.data.type === "event" && payload
      ? [SentryEvent.parse(JSON.parse(payload))]
      : [];
  });
};

const bodyOf = (request: Request): Sent => ({
  body: request.postDataBuffer()?.toString("utf8") ?? "",
});

export const createSystemUnderTest = async (page: Page) => {
  const reporting = createReporting(page);
  const sentToHoneycomb: Array<Sent> = [];
  const sentToSentry: Array<Sent> = [];
  const traceparentsOfReports: Array<string | undefined> = [];

  await page.route(`${HONEYCOMB_STAND_IN}/**`, async (route) => {
    sentToHoneycomb.push(bodyOf(route.request()));
    await route.fulfill({ status: 200, json: {} });
  });
  await page.route(`${SENTRY_STAND_IN}/**`, async (route) => {
    sentToSentry.push(bodyOf(route.request()));
    await route.fulfill({ status: 200, json: {} });
  });
  await page.route(REPORTS_TO_V2, async (route) => {
    if (route.request().method() === "POST") {
      traceparentsOfReports.push(route.request().headers()["traceparent"]);
    }
    await route.fallback();
  });

  const spansSentToHoneycomb = () =>
    sentToHoneycomb.flatMap(({ body }) =>
      ExportedSpans.parse(JSON.parse(body)).resourceSpans.flatMap(
        ({ scopeSpans }) => scopeSpans.flatMap(({ spans }) => spans),
      ),
    );

  return {
    ...reporting,
    throwAnErrorInTheApp: (message: string) =>
      page.evaluate((message) => {
        setTimeout(() => {
          throw new Error(message);
        });
      }, message),
    traceparentsOfReports: () => traceparentsOfReports,
    tracesOfReportsSentToHoneycomb: () => {
      const reports = new Set(traceparentsOfReports);
      return spansSentToHoneycomb()
        .map(toTraceparent)
        .filter((traceparent) => reports.has(traceparent));
    },
    errorsReportedToSentry: () =>
      sentToSentry.flatMap(({ body }) => readEvents(body)),
    everythingSentToHoneycomb: () =>
      sentToHoneycomb.map(({ body }) => body).join("\n"),
    everythingSentToSentry: () =>
      sentToSentry.map(({ body }) => body).join("\n"),
  };
};
