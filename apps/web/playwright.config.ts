import path from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { API_ENV, API_URL, REPO_ROOT, WEB_PORT, WEB_URL } from "./e2e/support/env";

// Needs the Docker database and mail catcher (`pnpm db:up`). Starts its own API (4100) and web app
// (3100) with a production build, against the throwaway `_e2e` database.
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  globalSetup: "./e2e/support/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: process.env["CI"] ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env["CI"] ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: WEB_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "pnpm --filter @app/api exec tsx src/server.ts",
      cwd: REPO_ROOT,
      url: `${API_URL}/api/v1/health`,
      env: { ...API_ENV, NODE_ENV: "development" },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `pnpm --filter @app/web exec next build && pnpm --filter @app/web exec next start --port ${WEB_PORT}`,
      cwd: REPO_ROOT,
      url: `${WEB_URL}/sign-in`,
      env: {
        NEXT_PUBLIC_API_URL: API_URL,
        NEXT_PUBLIC_SITE_URL: WEB_URL,
        NEXT_DIST_DIR: ".next-e2e",
        REVALIDATE_SECRET: API_ENV.REVALIDATE_SECRET,
        PUBLIC_REVALIDATE_SECONDS: "3600",
      },
      reuseExistingServer: false,
      timeout: 240_000,
    },
  ],
  outputDir: path.join(__dirname, "test-results"),
});
