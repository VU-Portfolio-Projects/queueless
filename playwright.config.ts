import { defineConfig, devices } from "@playwright/test";

// By default the tests start `netlify dev` (Next.js plus the local Netlify
// Database). Set E2E_BASE_URL to run the same tests against a deployed site.
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:8888";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "netlify dev --no-open",
        url: baseURL,
        reuseExistingServer: true,
        timeout: 180_000,
      },
});
