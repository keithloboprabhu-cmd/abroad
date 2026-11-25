import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

/**
 * End-to-end tests run against a production build (`npm run test:e2e` builds
 * first). Locally they use your installed Chrome; CI downloads Chromium.
 */
export default defineConfig({
  testDir: "./e2e",
  // Software rendering in CI is slow; give each test room.
  timeout: process.env.CI ? 120_000 : 60_000,
  workers: process.env.CI ? 2 : undefined,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    // Skip the globe's fly-ins and the board's flips so tests are not waiting on animation.
    // This also keeps the reduced-motion path covered.
    contextOptions: { reducedMotion: "reduce" },
    // The service worker caches the whole app on first load. Tests that are
    // not about offline use skip it so they are not all doing that at once.
    serviceWorkers: "block",
  },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        channel: process.env.CI ? undefined : "chrome",
        viewport: { width: 1280, height: 800 },
        // CI machines have no GPU, so the globe renders in software there.
        // Locally Chrome uses the real GPU, which is far faster.
        launchOptions: { args: process.env.CI ? ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] : [] },
      },
    },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
