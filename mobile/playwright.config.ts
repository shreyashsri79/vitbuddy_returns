import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  timeout: 60000,
  workers: 1,
  use: {
    baseURL: process.env.PREVIEW_URL || "http://localhost:8081",
    headless: true,
    viewport: { width: 1440, height: 1000 },
    launchOptions: {
      ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
        ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
        : {}),
      args: ["--no-sandbox"],
    },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: process.env.PREVIEW_URL
    ? undefined
    : {
        command:
          "npx expo start --web --port 8081 --max-workers 2 --clear --no-dev",
        url: "http://localhost:8081",
        reuseExistingServer: !process.env.CI,
        timeout: 120000,
        env: {
          EXPO_NO_DOTENV: "1",
          EXPO_PUBLIC_AUTH_MODE: "demo",
          EXPO_PUBLIC_API_URL: "",
          EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: "",
        },
      },
});
