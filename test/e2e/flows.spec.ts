// L4: whole flows through the real app (sandboxed, fake servers), including `claude-buddy` and the guard as their own processes.
import { expect, test } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { configuredState, launch, REPO, type Launched } from './launch';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const ELECTRON = require('electron') as unknown as string;
const $ = (l: Launched, id: string) => l.page.locator(`[data-testid="${id}"]`);
const envOf = async (l: Launched) => ({
  ...process.env, CLAUDEBUDDY_SANDBOX: l.root, CLAUDEBUDDY_ENDPOINTS: JSON.stringify(l.world.endpoints), CLAUDEBUDDY_STUN: '104.28.1.1', CLAUDEBUDDY_LANGS: 'en-US;zh-CN',
});
/** `claude-buddy` as its own process; async, because the fake servers live in this very process */
const cli = async (l: Launched, ...args: string[]) => {
  const child = spawn(ELECTRON, [REPO, '--run-script', path.join(REPO, 'dist', 'cli', 'claude-buddy.js'), ...args], { env: await envOf(l) });
  let stdout = '';
  child.stdout!.on('data', c => { stdout += String(c); });
  const status = await new Promise<number | null>(r => child.on('close', r));
  return { status, stdout };
};

test('S-03 the AI runs claude-buddy setup; the 开始 page notices by itself, checks, comes in and notifies', async () => {
  const l = await launch({ os: { prompts: ['DJ0001-01', 'tok_fake_0123456789'] } });
  try {
    await expect($(l, 'start')).toBeVisible();
    await $(l, 'start-copy').click();
    await expect($(l, 'start-copy')).toHaveText('再复制一次');
    await expect($(l, 'start-wait')).toBeVisible();
    expect(await l.app.evaluate(({ clipboard }) => clipboard.readText())).toContain('~/.claudebuddy/skill');
    // the guard's reports do not replace the 开始 page while the AI works
    await l.page.waitForTimeout(2500);
    await expect($(l, 'start')).toBeVisible();
    const r = await cli(l, 'setup', '--order');
    expect(r.stdout).toContain('结论：全部配好了');
    await expect($(l, 'state-word')).toHaveText('LOCKED', { timeout: 30_000 });
    expect(l.lines('notifications.log')).toContain('已配好｜Claude 只走 203.0.113.10');
    // L-02: the token went through the input box only, never into a file in plain text
    expect(l.file('home', '.claudebuddy', 'state.json')).not.toContain('tok_fake_0123456789');
    // S-04: the skill the prompt points at is there
    expect(l.file('home', '.claudebuddy', 'skill', 'SKILL.md')).toContain('claude-buddy setup');
  } finally { await l.close(); }
});

test('G-01 the guard runs as its own process: with the window closed it closes a Claude on a drifted IP and keeps it closed', async () => {
  const l = await launch({ state: configuredState(), os: { netguard: true, guard: true } });
  let guard: ChildProcess | null = null;
  try {
    await l.app.close();
    guard = spawn(ELECTRON, [REPO, '--run-script', path.join(REPO, 'dist', 'main', 'guard-daemon.js')], { env: await envOf(l), stdio: 'ignore' });
    l.world.state.rulesLoaded = false;
    l.setOs({ processes: [{ pid: 4321, command: '/Applications/Claude.app/Contents/MacOS/Claude' }] });
    await expect.poll(() => l.lines('actions.log'), { timeout: 40_000 }).toContain('kill 4321');
    expect(l.lines('notifications.log').some(n => n.startsWith('已'))).toBe(true);
    const guardFile = JSON.parse(l.file('home', '.claudebuddy', 'guard.json')!);
    expect(guardFile.blocked).toContain('198.51.100.77');
    // G-02: started again, it is closed at once
    l.setOs({ processes: [{ pid: 4322, command: '/Users/u/.local/bin/claude' }] });
    await expect.poll(() => l.lines('actions.log'), { timeout: 10_000 }).toContain('kill 4322');
  } finally { guard?.kill(); await l.close(); }
});

test('U-03 a forced upgrade locks the window; the guard keeps working', async () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(REPO, 'remote', 'config.json'), 'utf8'));
  const l = await launch({ state: configuredState(), os: { netguard: true, guard: true }, config: { ...cfg, minVersion: '26.11.2', latest: { ...cfg.latest, version: '26.11.2' } } });
  try {
    await expect($(l, 'upgrade')).toBeVisible();
    await expect($(l, 'upgrade')).toContainText('请升级到 26.11.2');
    const forced = await l.page.evaluate(() => (window as unknown as { buddy: { invoke(c: string, a?: unknown): Promise<{ kind?: string }> } }).buddy.invoke('fix:run', { kind: 'clash' }));
    expect(forced.kind).toBe('version-required');
    const r = await cli(l, 'status');
    expect(r.stdout).toContain('锁定 IP');
  } finally { await l.close(); }
});

test('N-01 no network: 网络问题 with only 去社群咨询 and 重试; H-01 去社群咨询 copies the report and comes back to the lock', async () => {
  const l = await launch({ state: configuredState(), world: { networkOk: false } });
  try {
    await expect($(l, 'network')).toBeVisible();
    await expect($(l, 'network').locator('button')).toHaveText(['去社群咨询', '重试']);
    await $(l, 'network').locator('[data-testid="help-link"]').click();
    await expect($(l, 'community-copied')).toBeVisible();
    expect(await l.app.evaluate(({ clipboard }) => clipboard.readText())).toContain('ClaudeBuddy');
    await $(l, 'nav-tools').click();
    await expect($(l, 'network')).toBeVisible();
    l.world.state.networkOk = true;
    await $(l, 'network-retry').click();
    await expect($(l, 'network')).toBeHidden({ timeout: 10_000 });
  } finally { await l.close(); }
});

test('M-02 a shop card opens the shop in the right-side browser with utm_source=claudebuddy and the version; B-01 only the panel, closable', async () => {
  const l = await launch({ state: configuredState(), os: { netguard: true } });
  try {
    await $(l, 'nav-shop').click();
    // the card lifts on hover (a transform), which can keep Playwright waiting for it to stand still: click it directly
    await $(l, 'shop-ip').dispatchEvent('click');
    await expect($(l, 'browser-panel')).toBeVisible();
    const url = new URL(await $(l, 'browser-address').inputValue());
    expect(url.hostname).toBe('shop.humanslive.ai');
    expect(url.searchParams.get('utm_source')).toBe('claudebuddy');
    expect(url.searchParams.get('v')).toBe('26.11.1');
    await $(l, 'browser-close').click();
    await expect($(l, 'browser-panel')).toBeHidden();
  } finally { await l.close(); }
});

test('P-05 the soft banner jumps to the shop card, which flashes; P-02 一键修复 fixes the time zone behind the password box', async () => {
  const l = await launch({ state: configuredState({ lockedType: 'datacenter', source: 'own' }), os: { netguard: true, zone: 'Asia/Shanghai' },
    world: { purity: { type: 'datacenter', score: 60, flags: [], locations: [{ country: 'US', region: 'California', city: 'Los Angeles' }] } } });
  try {
    await expect($(l, 'state-line')).toContainText('已拦截');
    await $(l, 'protect-fix').click();
    await $(l, 'dialog-confirm').click();
    await expect($(l, 'state-word')).not.toHaveText('BLOCKED', { timeout: 20_000 });
    expect(l.lines('actions.log')).toContain('admin set zone America/Los_Angeles accepted');
    await $(l, 'nudge-go').click();
    await expect($(l, 'shop-ip')).toHaveClass(/flash/);
  } finally { await l.close(); }
});

test('R-01 一键还原 from 设置 asks first and removes what ClaudeBuddy added', async () => {
  const l = await launch({ state: configuredState(), os: { netguard: true, guard: true } });
  try {
    await $(l, 'nav-settings').click();
    await $(l, 'set-restore').click();
    await expect($(l, 'dialog')).toContainText('后台守卫');
    await $(l, 'dialog-confirm').click();
    await expect.poll(() => l.osState().guard).toBe(false);
    // firewall rules that were there before ClaudeBuddy are not its to remove
    expect(l.osState().netguard).toBe(true);
  } finally { await l.close(); }
});
