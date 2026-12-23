import { z } from "zod";
import { toTraceparent } from "./trace-context.ts";

const HONEYCOMB_ENDPOINT = "https://api.honeycomb.io";

const APP_SERVICE_NAME = "atelio-web";

const HoneycombExport = z.object({
  apiKey: z.string().min(1).optional(),
  endpoint: z
    .url({
      protocol: /^https?$/,
      error:
        "VITE_HONEYCOMB_ENDPOINT must be the HTTP URL of Honeycomb's API, such as https://api.eu1.honeycomb.io.",
    })
    .default(HONEYCOMB_ENDPOINT),
});

// Security: an ingest key can only send spans, never read them, so it may ship in the bundle.
const { apiKey, endpoint } = HoneycombExport.parse({
  apiKey: import.meta.env.VITE_HONEYCOMB_API_KEY,
  endpoint: import.meta.env.VITE_HONEYCOMB_ENDPOINT,
});

// OTLP's numbers, from its protobuf definitions.
const SPAN_KIND_CLIENT = 3;
const STATUS_CODE_ERROR = 2;

const randomHex = (bytes: number): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

// OTLP counts in nanoseconds since the epoch; the page's clock gives milliseconds, to the microsecond.
const nowInNanoseconds = (): string =>
  (
    BigInt(Math.round((performance.timeOrigin + performance.now()) * 1000)) *
    1000n
  ).toString();

type FinishedSpan = Readonly<{
  traceId: string;
  spanId: string;
  name: string;
  startTimeUnixNano: string;
  url: URL;
  method: string;
  status: number | undefined;
}>;

const toOtlp = ({ url, method, status, ...span }: FinishedSpan) => ({
  resourceSpans: [
    {
      resource: {
        attributes: [
          { key: "service.name", value: { stringValue: APP_SERVICE_NAME } },
        ],
      },
      scopeSpans: [
        {
          scope: { name: APP_SERVICE_NAME },
          spans: [
            {
              ...span,
              kind: SPAN_KIND_CLIENT,
              endTimeUnixNano: nowInNanoseconds(),
              attributes: [
                { key: "http.request.method", value: { stringValue: method } },
                { key: "url.full", value: { stringValue: url.href } },
                ...(status === undefined
                  ? []
                  : [
                      {
                        key: "http.response.status_code",
                        value: { intValue: status },
                      },
                    ]),
              ],
              ...(status === undefined || status >= 400
                ? { status: { code: STATUS_CODE_ERROR } }
                : {}),
            },
          ],
        },
      ],
    },
  ],
});

const exportSpan = (key: string, span: FinishedSpan): void => {
  fetch(new URL("/v1/traces", endpoint), {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json", "x-honeycomb-team": key },
    body: JSON.stringify(toOtlp(span)),
  }).catch(() => undefined);
};

const reach = async (
  url: URL,
  init: RequestInit,
): Promise<Response | undefined> => {
  try {
    return await fetch(url, init);
  } catch {
    return undefined;
  }
};

/**
 * Never throws: a call that is never answered is `undefined`. Once Honeycomb is configured, the call
 * carries its span's `traceparent`, and the span is exported once, when the call ends.
 */
export const fetchTraced = async (
  url: URL,
  init: RequestInit & Readonly<{ method: string }>,
): Promise<Response | undefined> => {
  if (apiKey === undefined) return reach(url, init);
  const context = { traceId: randomHex(16), spanId: randomHex(8) };
  const startTimeUnixNano = nowInNanoseconds();
  const headers = new Headers(init.headers);
  headers.set("traceparent", toTraceparent(context));
  const response = await reach(url, { ...init, headers });
  exportSpan(apiKey, {
    ...context,
    name: `${init.method} ${url.pathname}`,
    startTimeUnixNano,
    url,
    method: init.method,
    status: response?.status,
  });
  return response;
};
