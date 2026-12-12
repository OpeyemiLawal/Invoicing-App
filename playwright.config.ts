import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Local test settings (see .env.e2e.example). Never your real project.
if (existsSync(".env.e2e")) process.loadEnvFile(".env.e2e");

const port = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://localhost:${port}`;
const chrome = process.env.E2E_CHROME_PATH;
// E2E_SERVER=start tests a production build (run `pnpm build` first with the
// same NEXT_PUBLIC_* values); the default is the dev server.
const serverCommand = process.env.E2E_SERVER === "start" ? "next start" : "next dev";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "e2e/report" }]],
  outputDir: "e2e/results",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    navigationTimeout: 60_000,
    actionTimeout: 20_000,
    locale: "en-NG",
    timezoneId: "Africa/Lagos",
    launchOptions: chrome ? { executablePath: chrome } : undefined,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Always start a fresh server wired to the LOCAL Supabase stack. An already
  // running dev server (which may point at your real project) is never reused:
  // if the port is busy the run stops instead.
  webServer: {
    command: `pnpm exec ${serverCommand} --port ${port}`,
    url: `${baseURL}/sign-in`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: process.env.E2E_SUPABASE_URL ?? "",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.E2E_SUPABASE_PUBLISHABLE_KEY ?? "",
      NEXT_PUBLIC_SITE_URL: baseURL,
    },
  },
});
