// @vitest-environment happy-dom
// L3: 工具, 封号权重, 商城, 社群, 设置.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderCommunity } from '../../ui/pages/community';
import { renderLearn } from '../../ui/pages/learn';
import { renderSettings } from '../../ui/pages/settings';
import { renderShop } from '../../ui/pages/shop';
import { renderTools } from '../../ui/pages/tools';
import { TID } from '../../ui/testids';
import { $, $$, called, fakeApi, page, ROWS, tick } from './fake-api';

let root: HTMLElement;
const clip: string[] = [];
beforeEach(() => {
  document.body.innerHTML = '';
  root = document.createElement('div');
  document.body.append(root);
  clip.length = 0;
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => { clip.push(t); } }, configurable: true });
});
const ctx = (api: ReturnType<typeof fakeApi>, extra: Record<string, unknown> = {}) => ({ api, root, go: vi.fn(), os: 'mac' as const, ...extra });

describe('工具', () => {
  it('T-01 two tabs, Claude 环境检测 first; IP 纯净度检测 can check another IP', async () => {
    const api = fakeApi({
      'purity:query': (a: { ip?: string }) => ({ ok: true, ip: a?.ip ?? '203.0.113.10', purity: a?.ip ? 34 : 92, word: a?.ip ? '不纯净' : '极度纯净',
        rows: [{ label: 'IP', value: a?.ip ?? '203.0.113.10', status: 'info', tip: '' }, { label: '类型', value: a?.ip ? '机房' : '住宅', status: a?.ip ? 'bad' : 'ok', tip: '住宅 IP 比机房 IP 更不容易被标记' }] }),
    });
    await renderTools(ctx(api));
    expect($(TID.tools.tabEnv)!.getAttribute('aria-selected')).toBe('true');
    $(TID.tools.tabPure)!.click();
    await tick();
    expect($(TID.tools.gauge)!.textContent).toContain('92');
    expect($(TID.tools.gauge)!.textContent).toContain('极度纯净');
    const input = $(TID.tools.ipInput) as HTMLInputElement;
    input.value = 'nope';
    $(TID.tools.query)!.click();
    expect($(TID.toast)!.textContent).toBe('IP 格式不对');
    input.value = '192.0.2.22';
    $(TID.tools.query)!.click();
    await tick();
    expect(called(api, 'purity:query').at(-1)!.args).toEqual({ ip: '192.0.2.22' });
    expect($(TID.tools.gauge)!.className).toContain('g-bad');
    expect($$(TID.tools.row).map(r => r.textContent)).toContain('类型ⓘ机房✕'.replace('ⓘ', 'i'));
    $(TID.tools.mine)!.click();
    await tick();
    expect(called(api, 'purity:query').at(-1)!.args).toEqual({});
    $(TID.tools.run)!.click();
    await tick();
    api.set('purity:query', { ok: false, ip: null, purity: null, word: '', rows: [], reason: '没查到，稍后再试' });
    $(TID.tools.run)!.click();
    await tick();
    expect($(TID.toast)!.textContent).toContain('没查到');
    $(TID.tools.tabEnv)!.click();
    expect($$(TID.tools.row)).toHaveLength(15);
  });

  it('T-02 fifteen rows, each with its ⓘ; a failing one has 修复', async () => {
    const rows = ROWS.map(r => (r.id === 'dns' ? { ...r, value: '泄露 · 114.114.114.114', status: 'bad' as const, fix: 'dns' as const } : r));
    const api = fakeApi({ 'protect:get': page({ rows }), 'checks:run': { rows: ROWS, page: page() }, 'fix:run': { ok: true } });
    const cleanup = await renderTools(ctx(api));
    const list = $$(TID.tools.row);
    expect(list).toHaveLength(15);
    expect(list.every(r => r.querySelector('.tip-i'))).toBe(true);
    expect($(TID.tools.head)!.textContent).toBe('1 项异常');
    expect(root.querySelector('.t-count')!.textContent).toBe('14/15');
    $(TID.tools.fix)!.click();
    await tick();
    $(TID.dialog.confirm)!.click();
    await tick();
    expect(called(api, 'fix:run')[0].args).toEqual({ kind: 'dns' });
    $(TID.tools.run)!.click();
    expect($(TID.tools.head)!.textContent).toBe('检测中');
    api.fire('checking', { done: 3, total: 7 });
    expect(root.querySelectorAll('.b-spin').length).toBeGreaterThan(0);
    await tick();
    expect($(TID.tools.head)!.textContent).toBe('全部通过');
    (cleanup as () => void)();
  });

  it('T-04 交给 AI 修复 on the 工具 page when something failed', async () => {
    const rows = ROWS.map(r => (r.id === 'clock' ? { ...r, status: 'bad' as const } : r));
    const api = fakeApi({ 'protect:get': page({ rows }) });
    await renderTools(ctx(api));
    $(TID.tools.aiFix)!.click();
    await tick();
    expect($(TID.aiFix.text)).not.toBeNull();
  });

  it('T-02 no check yet: runs one when the page opens', async () => {
    const api = fakeApi({ 'protect:get': page({ rows: [] }) });
    await renderTools(ctx(api));
    expect($(TID.tools.head)!.textContent).toBe('检测中');
    await tick();
    expect(called(api, 'checks:run')).toHaveLength(1);
  });
});

describe('封号权重', () => {
  it('W-01 three rows: 1 IP 稳定 (longest bar), 2 支付, 3 其他 (grey); one line each, details in ⓘ', async () => {
    const api = fakeApi();
    await renderLearn(ctx(api));
    const rows = $$(TID.learn.row);
    expect(rows.map(r => r.querySelector('b')!.textContent)).toEqual(['IP 稳定', '支付', '其他']);
    const widths = rows.map(r => parseInt((r.querySelector('.lw-bar i') as HTMLElement).style.width, 10));
    expect(widths[0]).toBe(Math.max(...widths));
    expect(rows[2].className).toContain('minor');
    expect(rows.every(r => r.querySelector('.tip-i'))).toBe(true);
    expect(rows[2].textContent).toContain('时区、语言、DNS、WebRTC');
  });

  it('W-02 the IP row says how long the IP has been locked; when it moves: red, with 买静态住宅 IP; 支付 → Claude 会员; 其他 → 工具', async () => {
    const go = vi.fn();
    const api = fakeApi();
    await renderLearn(ctx(api, { go }));
    expect($(TID.learn.ipState)!.textContent).toBe('203.0.113.10 已锁定 12 天');
    expect($(TID.learn.buyIp)).toBeNull();
    $(TID.learn.subs)!.click();
    expect(called(api, 'shop:open')[0].args).toEqual({ item: 'subs' });
    $(TID.learn.tools)!.click();
    expect(go).toHaveBeenCalledWith('tools');
    root.innerHTML = '';
    const rot = fakeApi({ 'protect:get': page({ ip30: 5, lockedSince: null, view: { state: 'risk', word: 'WARNING', title: '有风险', line: '30 天换了 5 个 IP', fix: null, rotating: true } }) });
    await renderLearn(ctx(rot, { go }));
    expect($(TID.learn.ipState)!.textContent).toBe('30 天换了 5 个 IP');
    expect($(TID.learn.ipState)!.className).toContain('bad');
    $(TID.learn.buyIp)!.click();
    expect(go).toHaveBeenCalledWith('shop', { highlight: 'ip' });
    root.innerHTML = '';
    await renderLearn(ctx(fakeApi({ 'protect:get': page({ view: { state: 'off', word: 'BLOCKED', title: '已拦截', line: 'Claude 的 IP 变了，已暂停 Claude', fix: null, rotating: false } }) })));
    expect($(TID.learn.ipState)!.textContent).toBe('IP 变了');
    root.innerHTML = '';
    await renderLearn(ctx(fakeApi({ 'protect:get': page({ lockedSince: Date.now() - 3600_000 }) })));
    expect($(TID.learn.ipState)!.textContent).toMatch(/已锁定 0\d:\d\d:\d\d/);
  });
});

describe('商城', () => {
  it('M-01 「微信 / 支付宝付款，付完自动发货」 and three cards side by side, no prices', async () => {
    const api = fakeApi();
    await renderShop(ctx(api));
    expect(root.querySelector('.shop-lead')!.textContent).toBe('微信 / 支付宝付款，付完自动发货');
    expect([TID.shop.ip, TID.shop.kyc, TID.shop.subs].map(id => $(id)!.querySelector('b')!.textContent)).toEqual(['静态住宅 IP', 'Claude KYC', 'Claude 会员']);
    expect([...$(TID.shop.ip)!.querySelectorAll('.shop-card-tag')].map(t => t.textContent)).toEqual(['防 Claude 封号', '黄金金同款']);
    expect([...$(TID.shop.kyc)!.querySelectorAll('.shop-card-tag')].map(t => t.textContent)).toEqual(['新']);
    expect(root.textContent).not.toMatch(/¥|\$|元/);
  });

  it('M-02 a card opens its shop page in the right-side browser (the main process adds the source and version)', async () => {
    const api = fakeApi();
    await renderShop(ctx(api));
    for (const id of [TID.shop.ip, TID.shop.kyc, TID.shop.subs]) $(id)!.click();
    expect(called(api, 'shop:open').map(c => c.args)).toEqual([{ item: 'ip' }, { item: 'kyc' }, { item: 'subs' }]);
  });

  it('P-05 coming from the soft banner, the IP card flashes twice', async () => {
    await renderShop(ctx(fakeApi(), { highlight: 'ip' }));
    expect($(TID.shop.ip)!.className).toContain('flash');
    expect($(TID.shop.kyc)!.className).not.toContain('flash');
  });
});

describe('社群', () => {
  it('C-01 the codes from the signed config when there are some, the bundled ones otherwise; the same words as CodexBuddy', async () => {
    await renderCommunity(ctx(fakeApi()));
    expect($(TID.community.qr)!.getAttribute('src')).toBe('assets/wechat-qr.png');
    expect($(TID.community.xhsQr)!.getAttribute('src')).toBe('assets/xhs-qr.png');
    for (const t of ['有问题？加我微信', '扫码加好友，拉你进交流群', '关注我，和我一起用 AI 改变世界', '黄金金不AI', 'AI 产品 · 机器工作，人类生活']) expect(root.textContent).toContain(t);
    root.innerHTML = '';
    await renderCommunity(ctx(fakeApi({ 'app:state': { version: '1', os: 'mac', versionStatus: 'allowed', upgradeRequired: null, configured: true, setupPrompt: '', community: { wechatQr: 'data:image/png;base64,AAA', xhsQr: 'data:image/png;base64,BBB' } } })));
    expect($(TID.community.qr)!.getAttribute('src')).toBe('data:image/png;base64,AAA');
    root.innerHTML = '';
    await renderCommunity(ctx(fakeApi({ 'app:state': () => Promise.reject(new Error('offline')) })));
    expect($(TID.community.qr)!.getAttribute('src')).toBe('assets/wechat-qr.png');
  });

  it('C-02 from 去社群咨询: 「✓ 检测结果已复制，加微信后粘贴发给我们」 on top', async () => {
    await renderCommunity(ctx(fakeApi(), { copied: true }));
    expect($(TID.community.copied)!.textContent).toBe('✓ 检测结果已复制，加微信后粘贴发给我们');
  });
});

describe('设置', () => {
  it('E-01 守卫: state, locked IP, 时区检查 (on by default), 防直连, 拦截记录', async () => {
    const api = fakeApi({ 'netguard:set': { ok: true } });
    await renderSettings(ctx(api));
    expect($(TID.settings.guardState)!.textContent).toBe('运行中');
    expect($(TID.settings.lockedIp)!.textContent).toBe('203.0.113.10');
    expect($(TID.settings.tzGate)!.getAttribute('aria-pressed')).toBe('true');
    $(TID.settings.tzGate)!.click();
    await tick();
    expect(called(api, 'settings:set')[0].args).toEqual({ key: 'tzGate', value: false });
    $(TID.settings.kills)!.click();
    await tick();
    expect($(TID.dialog.root)!.textContent).toContain('阻止启动 · 查不到出口 IP');
    $(TID.dialog.confirm)!.click();
    await tick();
    // turning 防直连 off asks first and says what it exposes
    $(TID.settings.netguard)!.click();
    await tick();
    expect($(TID.dialog.root)!.textContent).toContain('Claude 会用你的真实 IP 连出去');
    $(TID.dialog.cancel)!.click();
    await tick();
    expect(called(api, 'netguard:set')).toHaveLength(0);
    $(TID.settings.netguard)!.click();
    await tick();
    $(TID.dialog.confirm)!.click();
    await tick();
    expect(called(api, 'netguard:set')[0].args).toEqual({ on: false });
    api.set('settings:get', { guardRunning: true, blocked: true, lockedIp: null, tzGate: true, netguard: false, autostart: false, autoRenew: true, shopOrder: true, clashRunning: false, loggedIn: false, version: '26.11.1' });
    api.set('kills:get', []);
    root.innerHTML = '';
    await renderSettings(ctx(api));
    expect($(TID.settings.guardState)!.textContent).toBe('拦截中');
    expect($(TID.settings.lockedIp)!.textContent).toBe('—');
    $(TID.settings.netguard)!.click();
    await tick();
    expect(called(api, 'netguard:set').at(-1)!.args).toEqual({ on: true });
    $(TID.settings.kills)!.click();
    await tick();
    expect($(TID.dialog.root)!.textContent).toContain('还没有');
  });

  it('E-02 通用: 开机自启, AI skill prompt, 自动续费, Clash 重写规则, 账号', async () => {
    const api = fakeApi({ 'clash:rewrite': { ok: false, reason: '重写没成功：Clash Party 没有响应' } });
    await renderSettings(ctx(api));
    $(TID.settings.autostart)!.click();
    await tick();
    expect(called(api, 'settings:set')[0].args).toEqual({ key: 'autostart', value: false });
    $(TID.settings.skill)!.click();
    await tick();
    expect(clip[0]).toContain('~/.claudebuddy/skill');
    $(TID.settings.autoRenew)!.click();
    expect(called(api, 'shop:open')[0].args).toEqual({ item: 'order' });
    $(TID.settings.rewrite)!.click();
    await tick();
    expect($(TID.toast)!.textContent).toContain('重写没成功');
    $(TID.settings.account)!.click();
    await tick();
    $(TID.dialog.confirm)!.click();
    await tick();
    expect(called(api, 'account:logout')).toHaveLength(1);
    api.set('settings:get', { guardRunning: true, blocked: false, lockedIp: '1.1.1.1', tzGate: false, netguard: true, autostart: false, autoRenew: true, shopOrder: true, clashRunning: true, loggedIn: false, version: '26.11.1' });
    api.set('clash:rewrite', { ok: true });
    root.innerHTML = '';
    await renderSettings(ctx(api));
    expect($(TID.settings.autoRenew)!.textContent).toBe('已开');
    $(TID.settings.account)!.click();
    expect(called(api, 'shop:open').at(-1)!.args).toEqual({ item: 'login' });
    $(TID.settings.rewrite)!.click();
    await tick();
    expect($(TID.toast)!.textContent).toBe('已重写');
  });

  it('E-03 关于: version and 检查更新, 导出日志, 一键还原 (asks first, lists what goes)', async () => {
    const api = fakeApi({ 'log:export': { ok: true, file: '/x' }, 'restore:run': { ok: true } });
    await renderSettings(ctx(api));
    expect(root.textContent).toContain('版本 26.11.1');
    $(TID.settings.update)!.click();
    await tick();
    expect(root.textContent).toContain('已是最新');
    api.set('update:check', { kind: 'offline' });
    $(TID.settings.update)!.click();
    await tick();
    expect(root.textContent).toContain('连不上网');
    api.set('update:check', { kind: 'new', version: '26.11.2', notes: '修好了' });
    $(TID.settings.update)!.click();
    await tick();
    expect($(TID.update.root)!.textContent).toContain('有新版本 26.11.2');
    $(TID.update.later)!.click();
    $(TID.settings.log)!.click();
    await tick();
    expect($(TID.toast)!.textContent).toBe('已保存到「下载」');
    api.set('log:export', { ok: false });
    $(TID.settings.log)!.click();
    await tick();
    expect($(TID.toast)!.querySelector('.msg')!.textContent).toBe('没保存成');
    $(TID.settings.restore)!.click();
    await tick();
    expect($(TID.dialog.root)!.textContent).toContain('后台守卫');
    expect($(TID.dialog.root)!.textContent).toContain('Claude 与 Clash Party 保留');
    expect($(TID.dialog.confirm)!.className).toContain('danger');
    $(TID.dialog.confirm)!.click();
    await tick();
    expect(called(api, 'restore:run')).toHaveLength(1);
    api.set('restore:plan', { lines: [] });
    api.set('restore:run', { ok: false });
    $(TID.settings.restore)!.click();
    await tick();
    expect($(TID.dialog.root)!.textContent).toContain('没有要删的');
    $(TID.dialog.confirm)!.click();
    await tick();
    expect($(TID.toast)!.querySelector('.msg')!.textContent).toBe('还原没成功');
    $(TID.settings.restore)!.click();
    await tick();
    $(TID.dialog.cancel)!.click();
    await tick();
    expect(called(api, 'restore:run')).toHaveLength(2);
  });
});
