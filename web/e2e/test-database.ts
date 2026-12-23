export const TEST_DATABASE_URL =
  process.env["TEST_DATABASE_URL"] ??
  "postgres://atelio:atelio@localhost:5433/app_test";
