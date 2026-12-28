import { defineConfig } from "@playwright/test";

process.loadEnvFile(".env.local");

// Спершу npm run build, потім npm run test:e2e. Перед запуском база наповнюється демоданими.
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 30_000,
  // PW_CHANNEL=chrome: узяти встановлений Chrome замість браузера Playwright.
  use: { channel: process.env.PW_CHANNEL, baseURL: "http://localhost:3105", locale: "uk-UA", viewport: { width: 390, height: 844 }, hasTouch: true },
  webServer: {
    command: "npm run seed -- --reset && npx next start -p 3105",
    url: "http://localhost:3105/login",
    env: { INSECURE_COOKIES: "1" }, // локально без HTTPS
  },
});
