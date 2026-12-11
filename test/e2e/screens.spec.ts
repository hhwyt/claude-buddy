// L4: every screen of design/screens.html, day and night, against its baseline image (P-01, P-02, P-05, S-01, T-01,
// W-01, M-01, U-02, U-03, N-01, B-01, V-01, V-02). Moving parts (the locked timer, latency) are masked.
import { expect, test } from '@playwright/test';
import { open, SCREENS } from './screens';

for (const theme of ['light', 'dark'] as const) {
  for (const screen of SCREENS) {
    test(`V-01 ${screen.name} ${theme}`, async () => {
      const l = await open(screen, theme);
      try {
        await expect(l.page).toHaveScreenshot(`${screen.name}-${theme}.png`, {
          animations: 'disabled', caret: 'hide', maxDiffPixelRatio: 0.01,
          mask: [l.page.locator('[data-testid="metric-locked"]'), l.page.locator('[data-testid="metric-latency"]'), l.page.locator('[data-testid="days-left"]'), l.page.locator('.lw-st')],
        });
      } finally { await l.close(); }
    });
  }
}
