// 真机 (real device): run inside the dedicated macOS test account, with ClaudeBuddy installed in /Applications and
// configured by an AI from the 开始 prompt. Touches the real network, Clash Party, LuLu and Claude: never on a daily
// account. CLAUDEBUDDY_REAL=1 npx playwright test -c playwright.real.config.ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'test/real',
  testMatch: '**/*.spec.ts',
  timeout: 10 * 60_000,
  workers: 1,
  reporter: [['list']],
});
