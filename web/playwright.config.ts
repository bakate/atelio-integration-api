import { defineConfig, devices } from "@playwright/test";
import { LOCAL_APP_PORT, LOCAL_ENTRY_POINT_URL } from "./src/local.ts";

const APP_URL = `http://localhost:${LOCAL_APP_PORT}`;
const TEST_DATABASE_URL =
  process.env["TEST_DATABASE_URL"] ??
  "postgres://atelio:atelio@localhost:5433/app_test";
const reuseExistingServer = !process.env["CI"];

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  forbidOnly: !reuseExistingServer,
  reporter: reuseExistingServer
    ? "list"
    : [["list"], ["html", { open: "never" }]],
  use: { baseURL: APP_URL, trace: "retain-on-failure" },
  projects: [
    {
      name: "phone",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 360, height: 780 },
        hasTouch: true,
      },
    },
  ],
  webServer: [
    {
      name: "entry point",
      command: "deno run --allow-net --allow-env src/main.ts",
      cwd: "../api",
      port: Number(new URL(LOCAL_ENTRY_POINT_URL).port),
      env: { DATABASE_URL: TEST_DATABASE_URL, APP_ORIGIN: APP_URL },
      reuseExistingServer,
    },
    {
      name: "app",
      command: `pnpm build && pnpm preview --port ${LOCAL_APP_PORT} --strictPort`,
      url: APP_URL,
      env: { VITE_ENTRY_POINT_URL: LOCAL_ENTRY_POINT_URL },
      reuseExistingServer,
    },
  ],
});
