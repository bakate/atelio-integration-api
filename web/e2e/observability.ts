// The app under test is built with these: .invalid never resolves, so nothing leaves the machine.
export const SENTRY_STAND_IN = "https://sentry.invalid";
export const HONEYCOMB_STAND_IN = "https://honeycomb.invalid";
export const RELEASE = "e2e-commit";

export const OBSERVED_BUILD = {
  VITE_SENTRY_DSN: "https://e2e@sentry.invalid/1",
  VITE_HONEYCOMB_API_KEY: "e2e-ingest-key",
  VITE_HONEYCOMB_ENDPOINT: HONEYCOMB_STAND_IN,
  WORKERS_CI_COMMIT_SHA: RELEASE,
  WORKERS_CI_BRANCH: "issue-45-e2e",
};
