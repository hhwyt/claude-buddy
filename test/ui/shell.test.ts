// @vitest-environment happy-dom
// L3: the shell, gates, help, toasts, updates, the right-side browser bar, colors.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../ui/app';
import { maskSecrets } from '../../ui/components/help';
import { mountBrowser } from '../../ui/components/browser';
import { NETWORK_RETRY_MS } from '../../ui/components/network';
import { toast } from '../../ui/components/toast';
import { TID } from '../../ui/testids';
import { $, $$, called, fakeApi, page, tick } from './fake-api';

let root: HTMLElement;
const clip: string[] = [];
beforeEach(() => {
  document.body.innerHTML = '';
  document.documentElement.className = '';
  root = document.createElement('div');
  document.body.append(root);
  clip.length = 0;
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => { clip.push(t); } }, configurable: true });
  vi.useRealTimers();
});
const settle = async () => { for (let i = 0; i < 5; i++) await tick(); };

describe('shell', () => {
  it('P-06 the dot next to 保护 follows the state', async () => {
    const api = fakeApi();
    await createApp(root, api);
    await settle();
    expect($(TID.shell.navDot)!.className).toBe('nav-dot s-ok');
    api.fire('protect', page({ view: { state: 'off', word: 'BLOCKED', title: '已拦截', line: '', fix: null, rotating: false } }));
    expect($(TID.shell.navDot)!.className).toBe('nav-dot s-off');
    api.fire('protect', page({ view: { state: 'risk', word: 'WARNING', title: '有风险', line: '', fix: null, rotating: false } }));
    expect($(TID.shell.navDot)!.className).toBe('nav-dot s-risk');
  });

  it('M-03 商城 carries a small KYC with the three goods on hover', async () => {
    await createApp(root, fakeApi());
    const shop = $(TID.shell.navShop)!;
    expect(shop.querySelector('.nav-mark')!.textContent).toBe('KYC');
    expect(shop.querySelector('.nav-tip')!.textContent).toBe('住宅 IP · Claude KYC · Claude 会员');
  });

  it('P-06 the sidebar has 保护, 工具, 封号权重, 商城, 社群, 设置 and the version; pages switch', async () => {
    const api = fakeApi();
    const app = await createApp(root, api);
    expect([...root.querySelectorAll('.nav-item')].map(n => n.firstChild!.textContent)).toEqual(['保护', '工具', '封号权重', '商城', '社群', '设置']);
    expect($(TID.shell.version)!.textContent).toBe('ClaudeBuddy 26.11.1');
    for (const [id, route] of [[TID.shell.navTools, 'tools'], [TID.shell.navLearn, 'learn'], [TID.shell.navShop, 'shop'], [TID.shell.navCommunity, 'community'], [TID.shell.navSettings, 'settings']] as const) {
      $(id)!.click();
      await settle();
      expect(app.route()).toBe(route);
      expect($(id)!.getAttribute('aria-current')).toBe('page');
    }
    $(TID.shell.browser)!.click();
    expect(called(api, 'browser:show')).toHaveLength(1);
  });

  it('H-01 去社群咨询 copies the check results and the log (secrets masked), then opens 社群 with 「已复制」', async () => {
    const api = fakeApi();
    const app = await createApp(root, api);
    toast('修复没成功：Clash Party 没有响应', { error: true });
    $(TID.help)!.click();
    await settle();
    expect(clip[0]).toContain('ClaudeBuddy 26.11.1');
    expect(clip[0]).not.toContain('hunter22');
    expect(clip[0]).not.toContain('abcdef12345');
    expect(app.route()).toBe('community');
    expect($(TID.community.copied)).not.toBeNull();
    expect($(TID.toast)).toBeNull();
    expect(maskSecrets('Bearer abcdefgh https://x.example/s?token=1')).toBe('Bearer •••• https://x.example/s?••••');
  });

  it('H-02 an error is a white card with a red ✕, 8 seconds, with 去社群咨询, in plain words', () => {
    vi.useFakeTimers();
    const el = toast('修复没成功：Clash Party 没有响应', { error: true });
    expect(el.className).toBe('toast error');
    expect(el.querySelector('.toast-x')!.textContent).toBe('✕');
    expect(el.querySelector(`[data-testid="${TID.help}"]`)!.textContent).toBe('去社群咨询');
    vi.advanceTimersByTime(7900);
    expect(el.isConnected).toBe(true);
    vi.advanceTimersByTime(200);
    expect(el.isConnected).toBe(false);
    const plain = toast('已复制');
    expect(plain.className).toBe('toast');
    vi.advanceTimersByTime(3000);
    expect(plain.isConnected).toBe(false);
  });

  it('N-01 no network: 「网络问题」 with only 去社群咨询 and 重试; it checks again by itself and unlocks', async () => {
    let online = false;
    const api = fakeApi({ 'network:check': () => ({ ok: online }) });
    await createApp(root, api);
    await settle();
    const lock = $(TID.network.root)!;
    expect(lock.hidden).toBe(false);
    expect([...lock.querySelectorAll('button')].map(b => b.textContent)).toEqual(['去社群咨询', '重试']);
    expect((root.querySelector('.shell') as HTMLElement).inert).toBe(true);
    // 去社群咨询 tucks the lock away; leaving 社群 puts it back
    $(TID.help, lock)!.click();
    await settle();
    expect(lock.hidden).toBe(true);
    $(TID.shell.navTools)!.click();
    await settle();
    expect(lock.hidden).toBe(false);
    $(TID.network.retry)!.click();
    expect(($(TID.network.retry) as HTMLButtonElement).disabled).toBe(true);
    await settle();
    online = true;
    await new Promise(r => setTimeout(r, NETWORK_RETRY_MS + 50));
    await settle();
    expect(lock.hidden).toBe(true);
  });

  it('N-01 the signed version config unreachable counts as no network', async () => {
    const api = fakeApi({ 'update:check': { kind: 'offline' } });
    await createApp(root, api);
    await settle();
    expect($(TID.network.root)!.hidden).toBe(false);
    api.fire('network', 'offline');
    api.fire('versionStatus', 'offline');
  });

  it('U-02 a normal update only lights 「有新版本」 at the bottom of the sidebar; clicking it opens 改了什么 + 稍后 / 立即更新 → 下载 → 重启', async () => {
    let release!: (v: unknown) => void;
    const api = fakeApi({ 'update:install': () => new Promise(r => { release = r; }) });
    await createApp(root, api);
    await settle();
    expect($(TID.update.badge)!.hidden).toBe(true);
    api.fire('update', { version: '26.11.2', notes: '启动 Claude 前的纯净度检查更快\n修复了时区检查偶尔误报' });
    expect($(TID.update.badge)!.hidden).toBe(false);
    expect($(TID.update.badge)!.textContent).toContain('26.11.2');
    expect($(TID.update.root)).toBeNull();
    $(TID.update.badge)!.click();
    expect($$('dialog').length + $$(TID.update.root).length).toBe(1);
    expect([...$(TID.update.root)!.querySelectorAll('li')].map(l => l.textContent)).toEqual(['启动 Claude 前的纯净度检查更快', '修复了时区检查偶尔误报']);
    $(TID.update.now)!.click();
    expect($(TID.update.root)!.querySelector('h2')!.textContent).toBe('正在下载 26.11.2');
    api.fire('step', { flow: 'update', id: 'download', state: 'start', text: '40%' });
    expect(($(TID.update.progress) as HTMLProgressElement).value).toBe(40);
    release({ ok: true });
    await settle();
    expect($(TID.update.now)!.textContent).toBe('重启');
    $(TID.update.now)!.click();
    expect(called(api, 'update:install')).toHaveLength(2);
    $(TID.update.later)!.click();
    expect(called(api, 'update:dismiss')[0].args).toEqual({ version: '26.11.2' });
    // a failed download closes with an error toast
    api.set('update:install', { ok: false, reason: '更新包没下载下来，请检查网络后重试。' });
    $(TID.update.badge)!.click();
    $(TID.update.now)!.click();
    await settle();
    expect($(TID.toast)!.textContent).toContain('更新包没下载下来');
  });

  it('U-03 a forced upgrade covers ClaudeBuddy only; U-04 a failed download says why with 去社群咨询, 本次先跳过 and 重试', async () => {
    const required = { version: '26.11.2', notes: '', url: 'https://github.com/x' };
    const api = fakeApi({
      'app:state': { version: '26.11.1', os: 'mac', versionStatus: 'allowed', upgradeRequired: required, configured: true, setupPrompt: '', community: { wechatQr: null, xhsQr: null } },
      'upgrade:run': { ok: false, reason: '下载到一半断了，网络不稳。可以重试，会接着下载。' },
    });
    await createApp(root, api);
    await settle();
    const gate = $(TID.upgrade.root)!;
    expect(gate.textContent).toContain('升级后继续使用');
    expect(gate.textContent).toContain('请升级到 26.11.2');
    expect((root.querySelector('.shell') as HTMLElement).inert).toBe(true);
    expect($(TID.upgrade.skip)!.hidden).toBe(true);
    $(TID.upgrade.download)!.click();
    api.fire('step', { flow: 'upgrade', id: 'download', state: 'start', text: '56%' });
    await settle();
    expect(gate.textContent).toContain('升级没成功');
    expect(gate.textContent).toContain('下载到一半断了');
    expect($(TID.upgrade.skip)!.hidden).toBe(false);
    expect($(TID.help, gate)!.hidden).toBe(false);
    expect($(TID.upgrade.download)!.textContent).toBe('重试');
    $(TID.upgrade.skip)!.click();
    expect(called(api, 'upgrade:skip')).toHaveLength(1);
    api.fire('upgradeRequired', null);
    expect($(TID.upgrade.root)).toBeNull();
    expect((root.querySelector('.shell') as HTMLElement).inert).toBe(false);
    // the win build installs and quits; the mac one asks to drag the app
    api.set('upgrade:run', { ok: true });
    api.fire('upgradeRequired', required);
    $(TID.upgrade.download)!.click();
    await settle();
    expect($(TID.upgrade.root)!.textContent).toContain('拖进「应用程序」并替换');
  });

  it('B-01 the right-side browser bar: back, reload, read-only address, ✕; the page moves out of its way', () => {
    const api = fakeApi();
    mountBrowser(api, root);
    api.fire('browser', { open: true, url: 'https://shop.humanslive.ai/products/claude-kyc?utm_source=claudebuddy', canGoBack: false, width: 480 });
    expect(root.classList.contains('browser-expanded')).toBe(true);
    expect(root.style.getPropertyValue('--browser-width')).toBe('480px');
    expect(($(TID.browser.address) as HTMLInputElement).readOnly).toBe(true);
    expect(($(TID.browser.back) as HTMLButtonElement).disabled).toBe(true);
    $(TID.browser.reload)!.click();
    $(TID.browser.back)!.click();
    $(TID.browser.close)!.click();
    expect(called(api, 'browser:close')).toHaveLength(1);
    expect(called(api, 'browser:reload')).toHaveLength(1);
    api.fire('browser', { open: false, url: '', canGoBack: false, width: 0 });
    expect($(TID.browser.panel)).toBeNull();
  });

  it('S-03 when the AI finishes setup, the 保护 page redraws by itself', async () => {
    const api = fakeApi({ 'app:state': { version: '1', os: 'win', versionStatus: 'allowed', upgradeRequired: null, configured: false, setupPrompt: 'P', community: { wechatQr: null, xhsQr: null } } });
    await createApp(root, api);
    await settle();
    expect(document.documentElement.classList.contains('os-win')).toBe(true);
    expect($(TID.start.root)).not.toBeNull();
    api.set('app:state', { version: '1', os: 'win', versionStatus: 'allowed', upgradeRequired: null, configured: true, setupPrompt: 'P', community: { wechatQr: null, xhsQr: null } });
    api.fire('configured', true);
    await settle();
    expect($(TID.protect.word)).not.toBeNull();
  });
});

describe('colors', () => {
  const tokens = fs.readFileSync(path.join(__dirname, '..', '..', 'ui', 'tokens.css'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'ui', 'app.css'), 'utf8');
  it('V-01 two palettes following the system: 白天 all Claude orange #d97757, 晚上 dark #1b1b1a with orange #e08a6a; yellow only for risks, red only for errors', () => {
    expect(tokens).toMatch(/--orange: #d97757/);
    expect(tokens).toMatch(/@media \(prefers-color-scheme: dark\)[\s\S]*--bg: #1b1b1a[\s\S]*--orange: #e08a6a/);
    expect(tokens).not.toMatch(/--green/);
    expect(css).toMatch(/\.s-ok \{ --c: var\(--orange-ok\); \}/);
    expect(css).toMatch(/\.b-risk \{ background: var\(--amber\); \}/);
    expect(css).toMatch(/\.b-bad \{ background: var\(--red\); \}/);
    expect(css).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });
  it('V-02 white scale as in CodexBuddy; IP, time and scores monospace; no tinted backgrounds or gradients', () => {
    expect(tokens).toMatch(/--bg: #fff;[\s\S]*--side: #f9f9f9;[\s\S]*--line: #ededed;/);
    expect(css).toMatch(/\.mono \{ font-family: var\(--mono\)/);
    expect(css).toMatch(/\.h-metrics b[^}]*\}/);
    expect(css).not.toMatch(/gradient\(/);
    expect(css).not.toMatch(/\.panel[^{]*\{[^}]*background: var\(--orange-bg\)/);
  });
  it('V-03 the interface does not explain itself: explanations are ⓘ tips, settings rows have no description lines', async () => {
    const api = fakeApi();
    await createApp(root, api);
    $(TID.shell.navSettings)!.click();
    await settle();
    expect(root.querySelectorAll('.set-row .txt span:not(.tip-i)')).toHaveLength(0);
    expect(root.querySelectorAll('.tip-i').length).toBeGreaterThan(5);
    expect($(TID.shell.main)!.querySelectorAll('p').length).toBe(0);
  });
});
