import type { App } from "vue";
import { z } from "zod";

const SentryDsn = z
  .url({
    protocol: /^https?$/,
    error:
      "VITE_SENTRY_DSN must be the DSN of a Sentry project, such as https://<key>@o<organisation>.ingest.sentry.io/<project>.",
  })
  .optional();

const SENTRY_DSN = SentryDsn.parse(import.meta.env.VITE_SENTRY_DSN);

const RELEASE = import.meta.env.WORKERS_CI_COMMIT_SHA;

// Workers Builds deploys this branch to production and builds every other one as a preview (ADR 0015).
const PRODUCTION_BRANCH = "main";

// Without one, Sentry files every error under "production", a local run's included.
const environmentOf = (branch: string | undefined): string => {
  if (branch === undefined) return "development";
  return branch === PRODUCTION_BRANCH ? "production" : "preview";
};

export const reportErrors = async (app: App): Promise<void> => {
  if (SENTRY_DSN === undefined) return;
  const Sentry = await import("@sentry/vue");
  Sentry.init({
    app,
    dsn: SENTRY_DSN,
    ...(RELEASE === undefined ? {} : { release: RELEASE }),
    environment: environmentOf(import.meta.env.WORKERS_CI_BRANCH),
    // Privacy: a component's props could hold what a member typed; Sentry attaches them by default.
    attachProps: false,
  });
};
