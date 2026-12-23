/// <reference types="vite/client" />

type ImportMetaEnv = Readonly<{
  VITE_ENTRY_POINT_URL?: string;
  VITE_SENTRY_DSN?: string;
  VITE_HONEYCOMB_API_KEY?: string;
  VITE_HONEYCOMB_ENDPOINT?: string;
  WORKERS_CI_COMMIT_SHA?: string;
  WORKERS_CI_BRANCH?: string;
}>;

type ImportMeta = Readonly<{ env: ImportMetaEnv }>;
