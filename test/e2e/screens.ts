// The 21 screens of design/screens.html as sandbox scenarios (L4 baselines, day and night).
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Page } from '@playwright/test';
import { configuredState, launch, type LaunchOptions, type Launched } from './launch';

const RESIDENTIAL = '203.0.113.10';
const day = 86_400_000;
const history = (ips: string[]) => (root: string) => {
  const now = Date.now();
  const file = path.join(root, 'home', '.claudebuddy', 'ip-history.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(ips.map((ip, i) => ({ ip, first: now - (ips.length - i) * day, last: now - (ips.length - i - 1) * day + 1000 }))));
};
const lockedFor12Days = history([RESIDENTIAL]);
const ok: LaunchOptions = { state: configuredState(), os: { netguard: true, guard: true }, seed: lockedFor12Days };

export interface Screen { name: string; opts: LaunchOptions; then?: (l: Launched) => Promise<void> }

const go = (testid: string) => async (l: Launched) => { await l.page.locator(`[data-testid="${testid}"]`).click(); await settle(l.page); };
export async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() => !document.querySelector('.b-spin, .radar.fast'), undefined, { timeout: 20_000 }).catch(() => undefined);
  await page.mouse.move(1, 600);
  await page.waitForTimeout(300);
}

export const SCREENS: Screen[] = [
  { name: '01-start', opts: { os: { clashRunning: false } } },
  { name: '02-protect-ok', opts: ok },
  { name: '03-protect-risk', opts: { ...ok, state: configuredState({ expiresOn: new Date(Date.now() + 2 * day).toISOString().slice(0, 10) }), os: { ...ok.os, dns: ['114.114.114.114'] } } },
  { name: '04-protect-off', opts: { ...ok, os: { ...ok.os, clashRunning: false } } },
  { name: '05-protect-drift', opts: { ...ok, world: { rulesLoaded: false } } },
  { name: '06-protect-tz', opts: { ...ok, os: { ...ok.os, zone: 'Asia/Shanghai' } } },
  { name: '07-protect-datacenter', opts: { ...ok, state: configuredState({ source: 'own', lockedType: 'datacenter' }), world: { purity: { type: 'datacenter', score: 65, flags: [], locations: [{ country: 'US', region: 'New Jersey', city: 'Piscataway' }] } } } },
  { name: '08-protect-rotating', opts: { ...ok, state: configuredState({ source: 'own' }), seed: history(['104.28.33.7', '172.69.12.88', '104.28.91.140', '162.158.40.23', '172.70.211.5', '104.23.8.66', '141.101.77.190', '172.68.3.51', RESIDENTIAL]) } },
  { name: '09-tools-ok', opts: ok, then: go('nav-tools') },
  { name: '10-tools-risk', opts: { ...ok, os: { ...ok.os, dns: ['114.114.114.114'] } }, then: go('nav-tools') },
  { name: '11-tools-aifix', opts: { ...ok, os: { ...ok.os, dns: ['114.114.114.114'] } }, then: async l => { await go('nav-tools')(l); await l.page.locator('[data-testid="tools-aifix"]').click(); } },
  { name: '12-learn-locked', opts: ok, then: go('nav-learn') },
  { name: '13-learn-rotating', opts: { ...ok, state: configuredState({ source: 'own' }), seed: history(['104.28.33.7', '172.69.12.88', RESIDENTIAL]) }, then: go('nav-learn') },
  { name: '14-shop', opts: ok, then: go('nav-shop') },
  { name: '15-community', opts: ok, then: go('nav-community') },
  { name: '16-settings', opts: ok, then: go('nav-settings') },
  { name: '17-update', opts: { ...ok, config: { latest: { version: '26.11.2', notes: '启动 Claude 前的纯净度检查更快\n修复了时区检查偶尔误报', macUrl: '', winUrl: '' } } }, then: async l => {
    await l.page.locator('[data-testid="update-badge"]').waitFor({ state: 'visible' });
    await l.page.locator('[data-testid="update-badge"]').click();
  } },
  { name: '18-upgrade', opts: { ...ok, config: { latest: { version: '26.11.2', notes: '', macUrl: 'https://github.com/hhwyt/claude-buddy-releases/releases/download/v26.11.2/ClaudeBuddy-26.11.2.dmg', winUrl: 'https://github.com/hhwyt/claude-buddy-releases/releases/download/v26.11.2/ClaudeBuddy-Setup-26.11.2.exe' }, minVersion: '26.11.2' } },
    then: async l => { await l.page.locator('[data-testid="upgrade"]').waitFor(); } },
  { name: '19-offline', opts: { ...ok, world: { networkOk: false } }, then: async l => { await l.page.locator('[data-testid="network"]:not([hidden])').waitFor(); } },
  { name: '20-error', opts: { ...ok, os: { ...ok.os, dns: ['114.114.114.114'], clashStuck: true } }, then: async l => {
    await l.page.locator('[data-testid="protect-fix"]').click();
    await l.page.locator('[data-testid="dialog-confirm"]').click();
    await l.page.locator('.toast.error').waitFor();
  } },
  { name: '21-browser', opts: ok, then: async l => {
    await go('nav-shop')(l);
    await l.page.locator('[data-testid="shop-kyc"]').click();
    await l.page.locator('[data-testid="browser-panel"]').waitFor();
  } },
];

export async function open(screen: Screen, theme: 'light' | 'dark'): Promise<Launched> {
  const config = screen.opts.config ? { ...JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'remote', 'config.json'), 'utf8')), ...screen.opts.config } : undefined;
  const l = await launch({ ...screen.opts, config, theme });
  // macOS shows scroll bars all the time when a mouse is connected (System Settings › Appearance): hidden here so the
  // baselines do not depend on that setting. Through the CSSOM, which the page's CSP allows
  await l.page.evaluate(() => { document.styleSheets[0].insertRule('::-webkit-scrollbar { display: none; }'); });
  await settle(l.page);
  await screen.then?.(l);
  if (!screen.name.includes('shop')) await l.page.mouse.move(1, 600);
  await l.page.waitForTimeout(400);
  return l;
}
