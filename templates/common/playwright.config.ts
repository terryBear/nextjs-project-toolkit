import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";

const port = Number(process.env.E2E_PORT || 4173);
const baseURL = `http://127.0.0.1:${port}`;
const web =
  process.env.E2E_APP_DIR ||
  (existsSync("apps/web/package.json") ? "apps/web" : ".");
const route = process.env.E2E_PATH || "/";
const production = process.env.E2E_PRODUCTION === "1";
export default defineConfig({
  testMatch: "**/*.pw.ts",
  testDir: existsSync("packages/e2e") ? "./packages/e2e" : "./tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"], browserName: "chromium" } },
  ],
  webServer: {
    cwd: web,
    command: `node node_modules/next/dist/bin/next ${production ? "start" : "dev"} --hostname 127.0.0.1 --port ${port}`,
    url: baseURL + route,
    timeout: 120000,
    reuseExistingServer: false,
  },
});
