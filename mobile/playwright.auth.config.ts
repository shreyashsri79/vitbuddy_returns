import { defineConfig } from "@playwright/test";
import base from "./playwright.config";
export default defineConfig({
  ...base,
  testDir: "./auth-e2e",
  outputDir: "./test-results-auth",
  use: {
    ...base.use,
    baseURL: "https://localhost:8084",
    ignoreHTTPSErrors: true,
    viewport: { width: 390, height: 844 },
  },
  webServer: {
    command: "node scripts/auth-test-server.mjs",
    url: "https://localhost:8084",
    ignoreHTTPSErrors: true,
    reuseExistingServer: false,
    timeout: 180000,
    env: {
      EXPO_NO_DOTENV: "1",
      EXPO_PUBLIC_AUTH_MODE: "google",
      EXPO_PUBLIC_API_URL: "https://localhost:8084/api/v1",
      EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID:
        "test-client.apps.googleusercontent.com",
    },
  },
});
