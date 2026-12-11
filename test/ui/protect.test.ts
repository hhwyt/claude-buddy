// @vitest-environment happy-dom
// L3: 开始 and 保护.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderProtect, START_POLL_MS, uptime } from '../../ui/pages/protect';
import { TID } from '../../ui/testids';
import { $, $$, called, fakeApi, page, tick } from './fake-api';

let root: HTMLElement;
const clip: string[] = [];
beforeEach(() => {
  document.body.innerHTML = '';
  root = document.createElement('div');
  document.body.append(root);
  clip.length = 0;
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => { clip.push(t); } }, configurable: true });
});
afterEach(() => vi.useRealTimers());
const ctx = (api: ReturnType<typeof fakeApi>, go = vi.fn()) => ({ api, root, go, os: 'mac' as const });

describe('开始', () => {
  it('S-01 before setup the protect page is 开始: one line with ⓘ, the prompt, 复制', async () => {
    const api = fakeApi({ 'app:state': { version: '1', os: 'mac', versionStatus: 'allowed', upgradeRequired: null, configured: false, setupPrompt: 'PROMPT', community: { wechatQr: null, xhsQr: null } } });
    await renderProtect(ctx(api));
    expect($(TID.start.root)!.querySelector('h1')!.textContent).toBe('开始');
    expect(root.textContent).toContain('把这段话粘给 Codex 等其他 AI');
    expect(root.querySelector('.tip-i')!.getAttribute('data-tip')).toBe('配好之前别用 Claude，它会走真实 IP');
    expect($(TID.start.copy)!.textContent).toBe('复制');
    expect(called(api, 'checks:run')).toHaveLength(0);
  });

  it('S-02 the prompt shown is the one from the signed config', async () => {
    const api = fakeApi({ 'app:state': { version: '1', os: 'win', versionStatus: 'allowed', upgradeRequired: null, configured: false, setupPrompt: '从签名配置来的文案 %USERPROFILE%\\.claudebuddy\\skill', community: { wechatQr: null, xhsQr: null } } });
    await renderProtect(ctx(api));
    expect($(TID.start.prompt)!.textContent).toBe('从签名配置来的文案 %USERPROFILE%\\.claudebuddy\\skill');
  });

  it('S-03 复制 → 再复制一次 and 等 AI 配好…; asks every 3 s; once configured, checks and shows the protect page', async () => {
    vi.useFakeTimers();
    let ready = false;
    const api = fakeApi({
      'app:state': { version: '1', os: 'mac', versionStatus: 'allowed', upgradeRequired: null, configured: false, setupPrompt: 'P', community: { wechatQr: null, xhsQr: null } },
      'start:poll': () => ({ configured: ready }),
    });
    await renderProtect(ctx(api));
    api.fire('protect', page());
    expect($(TID.start.root)).not.toBeNull();
    $(TID.start.copy)!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(clip).toEqual(['P']);
    expect($(TID.start.copy)!.textContent).toBe('再复制一次');
    expect($(TID.start.wait)!.hidden).toBe(false);
    expect($(TID.start.wait)!.textContent).toBe('等 AI 配好…');
    $(TID.start.copy)!.click();
    await vi.advanceTimersByTimeAsync(START_POLL_MS);
    expect(called(api, 'start:poll')).toHaveLength(1);
    ready = true;
    await vi.advanceTimersByTimeAsync(START_POLL_MS);
    await vi.advanceTimersByTimeAsync(0);
    expect($(TID.protect.word)!.textContent).toBe('LOCKED');
    expect(called(api, 'checks:run')).toHaveLength(1);
  });
});

describe('保护', () => {
  it('P-01 radar (three rings, cross, sweep) and the state word; faster while checking', async () => {
    let finish!: (v: unknown) => void;
    const api = fakeApi({ 'checks:run': () => new Promise(r => { finish = r; }) });
    const done = renderProtect(ctx(api));
    await tick();
    await tick();
    const radar = $(TID.protect.radar)!;
    expect(radar.classList.contains('fast')).toBe(true);
    expect($(TID.protect.word)!.textContent).toBe('SCANNING');
    expect(['r1', 'r2', 'r3', 'cross-x', 'cross-y', 'sweep'].every(c => radar.querySelector(`.${c}`))).toBe(true);
    finish({ rows: [], page: page({ view: { state: 'risk', word: 'WARNING', title: '有风险', line: '电脑看起来不在美国', fix: { kind: 'tz', label: '改成洛杉矶时区' }, rotating: false } }) });
    await done;
    await tick();
    expect($(TID.protect.radar)!.classList.contains('fast')).toBe(false);
    expect($(TID.protect.word)!.textContent).toBe('WARNING');
    expect(root.querySelector('.hard')!.className).toContain('s-risk');
    api.fire('protect', page({ view: { state: 'off', word: 'BLOCKED', title: '未保护', line: '代理断了，已暂停 Claude', fix: { kind: 'clash', label: '打开 Clash Party' }, rotating: false } }));
    expect($(TID.protect.word)!.textContent).toBe('BLOCKED');
  });

  it('P-02 a problem: one plain sentence, the one-click fix and 交给 AI 修复; a block is titled 已拦截', async () => {
    const blocked = page({ view: { state: 'off', word: 'BLOCKED', title: '已拦截', line: 'Claude 的 IP 变了，已暂停 Claude', fix: { kind: 'node', label: '一键修复' }, rotating: false } });
    const api = fakeApi({ 'protect:get': blocked, 'checks:run': { rows: [], page: blocked }, 'fix:run': { ok: true } });
    await renderProtect(ctx(api));
    await tick();
    expect($(TID.protect.line)!.textContent).toBe('已拦截 · Claude 的 IP 变了，已暂停 Claude');
    expect($(TID.protect.fix)!.textContent).toBe('一键修复');
    expect($(TID.protect.aiFix)!.textContent).toBe('交给 AI 修复');
    $(TID.protect.fix)!.click();
    await tick();
    expect($(TID.dialog.root)!.textContent).toContain('改回住宅节点？');
    $(TID.dialog.confirm)!.click();
    await tick();
    expect(called(api, 'fix:run')[0].args).toEqual({ kind: 'node' });
  });

  it('P-03 IP, 已锁定, 延迟, 纯净度 in monospace; then the days left and 续费', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const api = fakeApi();
    await renderProtect(ctx(api));
    await vi.advanceTimersByTimeAsync(0);
    expect($(TID.protect.ip)!.textContent).toBe('203.0.113.10');
    expect($(TID.protect.locked)!.textContent).toBe('12d 01:00:00');
    vi.advanceTimersByTime(2000);
    expect($(TID.protect.locked)!.textContent).toBe('12d 01:00:02');
    expect($(TID.protect.latency)!.textContent).toBe('412ms');
    expect($(TID.protect.purity)!.textContent).toBe('92');
    expect([TID.protect.ip, TID.protect.locked, TID.protect.latency, TID.protect.purity].every(id => $(id)!.classList.contains('mono'))).toBe(true);
    expect($(TID.protect.days)!.textContent).toBe('剩 18 天');
    $(TID.protect.renewLink)!.click();
    expect(called(api, 'shop:open')[0].args).toEqual({ item: 'renew' });
    expect(uptime(-1)).toBe('0d 00:00:00');
  });

  it('P-03 three days or less: the days turn yellow and 续费 is the button', async () => {
    const soon = page({ daysLeft: 2, view: { state: 'risk', word: 'WARNING', title: '有风险', line: 'IP 2 天后到期', fix: null, rotating: false } });
    const api = fakeApi({ 'protect:get': soon, 'checks:run': { rows: [], page: soon } });
    await renderProtect(ctx(api));
    await tick();
    expect($(TID.protect.days)!.className).toBe('warn');
    expect($(TID.protect.renew)!.textContent).toBe('续费');
    expect($(TID.protect.renewLink)).toBeNull();
    $(TID.protect.renew)!.click();
    expect(called(api, 'shop:open')[0].args).toEqual({ item: 'renew' });
  });

  it('P-04 a line whose IP changes: 30 天换了 N 个 IP, 已锁定 —', async () => {
    const rot = page({ lockedSince: null, ip30: 9, nudge: 'rotating', view: { state: 'risk', word: 'WARNING', title: '有风险', line: '30 天换了 9 个 IP', fix: null, rotating: true } });
    const api = fakeApi({ 'protect:get': rot, 'checks:run': { rows: [], page: rot } });
    await renderProtect(ctx(api));
    await tick();
    expect($(TID.protect.line)!.textContent).toBe('30 天换了 9 个 IP');
    expect($(TID.protect.locked)!.textContent).toBe('—');
    expect($(TID.protect.fix)).toBeNull();
  });

  it('P-05 the soft banner can be closed; 去商城 jumps to the shop card; 打开 opens the order for auto-renew', async () => {
    const go = vi.fn();
    const dc = page({ nudge: 'datacenter' });
    const api = fakeApi({ 'protect:get': dc, 'checks:run': { rows: [], page: dc } });
    await renderProtect(ctx(api, go));
    await tick();
    expect($(TID.protect.nudge)!.textContent).toContain('换成住宅 IP');
    $(TID.protect.nudgeGo)!.click();
    expect(go).toHaveBeenCalledWith('shop', { highlight: 'ip' });
    $(TID.protect.nudgeClose)!.click();
    await tick();
    expect(called(api, 'nudge:close')).toHaveLength(1);
    expect($(TID.protect.nudge)).toBeNull();
    const ar = page({ nudge: 'autorenew' });
    const api2 = fakeApi({ 'protect:get': ar, 'checks:run': { rows: [], page: ar } });
    root.innerHTML = '';
    await renderProtect(ctx(api2));
    await tick();
    expect($(TID.protect.nudge)!.textContent).toContain('打开自动续费');
    $(TID.protect.nudgeGo)!.click();
    expect(called(api2, 'shop:open')[0].args).toEqual({ item: 'order' });
  });

  it('F-01 each fix asks first where it changes something; refused or failed fixes say so', async () => {
    const run = async (kind: 'clash' | 'dns' | 'tz' | 'netguard', label: string, ok: boolean, confirm = true) => {
      const v = page({ view: { state: 'off', word: 'BLOCKED', title: '未保护', line: 'x', fix: { kind, label }, rotating: false } });
      const api = fakeApi({ 'protect:get': v, 'checks:run': { rows: [], page: v }, 'fix:run': { ok, reason: '修复没成功：Clash Party 没有响应' } });
      document.body.innerHTML = ''; root = document.createElement('div'); document.body.append(root);
      await renderProtect(ctx(api));
      await tick();
      $(TID.protect.fix)!.click();
      await tick();
      if (kind !== 'clash') ($(confirm ? TID.dialog.confirm : TID.dialog.cancel))!.click();
      await tick();
      return { api, toast: $(TID.toast)?.textContent ?? '' };
    };
    expect((await run('clash', '打开 Clash Party', true)).toast).toBe('已修复');
    expect((await run('dns', '一键修复', false)).toast).toContain('修复没成功');
    expect(called((await run('tz', '改成洛杉矶时区', true, false)).api, 'fix:run')).toHaveLength(0);
    expect(called((await run('netguard', '打开防直连', true)).api, 'fix:run')[0].args).toEqual({ kind: 'netguard' });
  });

  it('T-04 交给 AI 修复: the fix brief in a dialog with 复制', async () => {
    const v = page({ view: { state: 'risk', word: 'WARNING', title: '有风险', line: '电脑看起来不在美国', fix: { kind: 'dns', label: '一键修复' }, rotating: false } });
    const api = fakeApi({ 'protect:get': v, 'checks:run': { rows: [], page: v } });
    await renderProtect(ctx(api));
    await tick();
    $(TID.protect.aiFix)!.click();
    await tick();
    expect($(TID.aiFix.text)!.textContent).toBe('请帮我修复 ClaudeBuddy 检测出的问题');
    $(TID.dialog.confirm)!.click();
    await tick();
    expect(clip).toEqual(['请帮我修复 ClaudeBuddy 检测出的问题']);
    expect($$(TID.toast)[0].textContent).toBe('已复制，粘贴给你的 AI');
  });

  it('P-02 no fix to offer: only 交给 AI 修复', async () => {
    const v = page({ shopOrder: false, view: { state: 'risk', word: 'WARNING', title: '有风险', line: '浏览器语言有风险', fix: null, rotating: false } });
    const api = fakeApi({ 'protect:get': v, 'checks:run': () => Promise.reject(new Error('x')) });
    const cleanup = await renderProtect(ctx(api));
    await tick();
    expect($(TID.protect.aiFix)).not.toBeNull();
    expect($(TID.protect.days)).toBeNull();
    (cleanup as () => void)();
    // a check that comes back after the user moved to another page does not draw over it
    root.replaceChildren(document.createTextNode('商城'));
    api.fire('protect', v);
    expect(root.textContent).toBe('商城');
  });
});
