import type { MiddlewareHandler } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";

export const LOCAL_APP_ORIGIN = "http://localhost:5173";

const AppOrigin = z
  .url({
    protocol: /^https?$/,
    error:
      "APP_ORIGIN must be the HTTP origin of the app, such as https://atelio-web.<account>.workers.dev.",
  })
  .transform((url) => new URL(url).origin)
  .default(LOCAL_APP_ORIGIN);

export const appOrigin = (): string =>
  AppOrigin.parse(Deno.env.get("APP_ORIGIN"));

const DNS_LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

// Cloudflare Workers serves each preview at <preview>-<worker>.<account>.workers.dev, and only the
// account's owner can deploy there.
const isTheAppOrOneOfItsPreviews = (app: URL, origin: string): boolean => {
  if (!URL.canParse(origin)) return false;
  const { protocol, host } = new URL(origin);
  const suffix = `-${app.host}`;
  const preview = host.endsWith(suffix)
    ? host.slice(0, -suffix.length)
    : undefined;
  return protocol === app.protocol &&
    (host === app.host || DNS_LABEL.test(preview ?? ""));
};

export const allowTheApp = (origin: string): MiddlewareHandler => {
  const app = new URL(origin);
  return cors({
    origin: (requestOrigin) =>
      isTheAppOrOneOfItsPreviews(app, requestOrigin) ? requestOrigin : null,
  });
};
