import { defineConfig } from "@playwright/test";

/** Screen tests: the real front end in headless Chromium with a mocked Tauri backend. */
export default defineConfig({
  testDir: "tests/screen",
  fullyParallel: true,
  reporter: [
    ["list"],
    ["junit", { outputFile: "docs/logs/junit/playwright.xml" }],
  ],
  use: {
    baseURL: "http://localhost:1420",
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command: "pnpm dev",
    url: "http://localhost:1420",
    reuseExistingServer: true,
  },
});
