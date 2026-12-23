import { defineConfig, devices } from "@playwright/test";
import { OBSERVED_BUILD } from "./e2e/observability.ts";
import { TEST_DATABASE_URL } from "./e2e/test-database.ts";
import { LOCAL_APP_PORT, LOCAL_ENTRY_POINT_URL } from "./src/local.ts";

const APP_URL = `http://localhost:${LOCAL_APP_PORT}`;
const reuseExistingServer = !process.env["CI"];

const PHONE = {
  ...devices["Desktop Chrome"],
  viewport: { width: 360, height: 780 },
  hasTouch: true,
};

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  globalSetup: "./e2e/seed.ts",
  forbidOnly: !reuseExistingServer,
  reporter: reuseExistingServer
    ? "list"
    : [["list"], ["html", { open: "never" }]],
  use: { baseURL: APP_URL, trace: "retain-on-failure" },
  // The huddle is run at the board, on a tablet; everything else on a phone. Reporting adds tickets
  // to the demonstration zone, whose huddle the tablet's scenarios read and end: it runs after them.
  projects: [
    {
      name: "phone",
      testIgnore: ["huddle.e2e.ts", "report.e2e.ts", "observability.e2e.ts"],
      use: PHONE,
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
    {
      name: "reporting on a phone",
      testMatch: ["report.e2e.ts", "observability.e2e.ts"],
      dependencies: ["tablet"],
      use: PHONE,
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
      env: { VITE_ENTRY_POINT_URL: LOCAL_ENTRY_POINT_URL, ...OBSERVED_BUILD },
      reuseExistingServer,
    },
  ],
});
