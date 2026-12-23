import { defineConfig, devices } from "@playwright/test";
import { TEST_DATABASE_URL } from "./e2e/test-database.ts";
import { LOCAL_APP_PORT, LOCAL_ENTRY_POINT_URL } from "./src/local.ts";

const APP_URL = `http://localhost:${LOCAL_APP_PORT}`;
const reuseExistingServer = !process.env["CI"];

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  globalSetup: "./e2e/seed.ts",
  forbidOnly: !reuseExistingServer,
  reporter: reuseExistingServer
    ? "list"
    : [["list"], ["html", { open: "never" }]],
  use: { baseURL: APP_URL, trace: "retain-on-failure" },
  // The huddle is run at the board, on a tablet; everything else on a phone.
  projects: [
    {
      name: "phone",
      testIgnore: "huddle.e2e.ts",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 360, height: 780 },
        hasTouch: true,
      },
    },
    {
      name: "tablet",
      testMatch: "huddle.e2e.ts",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 768, height: 1024 },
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
