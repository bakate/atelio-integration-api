import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [vue()],
  // Cloudflare's Workers Builds sets the commit and the branch it builds: Sentry's reports carry them
  // as their release and environment.
  envPrefix: ["VITE_", "WORKERS_CI_COMMIT_SHA", "WORKERS_CI_BRANCH"],
  test: {
    environment: "happy-dom",
    include: ["tests/**/*.test.ts"],
  },
});
