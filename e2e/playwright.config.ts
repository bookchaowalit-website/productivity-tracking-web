import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? 4173);

// Runs the production build on this machine: what a visitor gets, with nothing sent to the live site.
export default defineConfig({
  testDir: ".",
  testMatch: "*.e2e.ts",
  outputDir: "../test-results",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: { baseURL: `http://localhost:${port}`, contextOptions: { reducedMotion: "reduce" } },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: `npm run build && npm run start -- -p ${port}`,
    cwd: "..",
    url: `http://localhost:${port}`,
    timeout: 240_000,
    reuseExistingServer: false,
    // NextAuth needs a secret and its own address to answer; these values are for this test server only.
    env: {
      NEXT_TELEMETRY_DISABLED: "1",
      NEXTAUTH_SECRET: "e2e-test-server-only",
      NEXTAUTH_URL: `http://localhost:${port}`,
      // A made-up provider, so the sign-in page has a button; the tests never press it.
      NEXTAUTH_GITHUB_CLIENT_ID: "e2e-not-real",
      NEXTAUTH_GITHUB_CLIENT_SECRET: "e2e-not-real",
    },
  },
});
