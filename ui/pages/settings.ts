// 设置 (E-01..E-03, R-01, U-02): 守卫, 通用, 关于.
import type { SettingsView } from '../../electron/main/ipc-contract.js';
import { dialog } from '../components/dialog.js';
import { tip } from '../components/tip.js';
import { toast } from '../components/toast.js';
import { h } from '../dom.js';
import { TID } from '../testids.js';
import type { Page } from './types.js';
import { showUpdate } from './update.js';

export const renderSettings: Page = async ctx => {
  const { api, root } = ctx;
  let s: SettingsView = await api.invoke('settings:get');
  const reload = async () => { s = await api.invoke('settings:get'); draw(); };
  const sw = (testid: string, on: boolean, onclick: () => void) =>
    h('button', { class: 'switch', type: 'button', role: 'switch', 'aria-pressed': String(on), 'data-testid': testid, onclick });
  const row = (title: string, right: (Node | null)[], text?: string) =>
    h('div', { class: 'set-row' }, h('div', { class: 'txt' }, h('b', {}, title), tip(text)), h('div', { class: 'right' }, ...right));
  const small = (testid: string, label: string, onclick: () => void, extra = '') =>
    h('button', { class: `btn small${extra}`, type: 'button', 'data-testid': testid, onclick }, label);

  async function netguard(): Promise<void> {
    if (s.netguard && !(await dialog({ title: '确定关闭？', lines: ['代理断开时，Claude 会用你的真实 IP 连出去。'], confirm: '关闭', cancel: '取消', danger: true }))) return;
    const r = await api.invoke('netguard:set', { on: !s.netguard });
    if (r.ok) toast(s.netguard ? '已关闭' : '已打开'); else toast(r.reason ?? '没做成', { error: true });
    await reload();
  }
  async function kills(): Promise<void> {
    const list = await api.invoke('kills:get');
    await dialog({ title: '拦截记录', confirm: '关闭', body: h('div', { class: 'kills' },
      ...(list.length ? list.map(k => h('div', { class: 'k-row' }, h('time', {}, k.time), h('b', {}, k.reason))) : [h('p', { class: 'empty' }, '还没有')])) });
  }
  async function skill(): Promise<void> {
    const { setupPrompt } = await api.invoke('app:state');
    try { await navigator.clipboard.writeText(setupPrompt); } catch { /* the toast still says what to do */ }
    toast('已复制，粘给 Codex 等其他 AI');
  }
  async function rewrite(button: HTMLButtonElement): Promise<void> {
    button.replaceChildren(h('span', { class: 'spin-s' }));
    const r = await api.invoke('clash:rewrite');
    if (r.ok) toast('已重写'); else toast(r.reason ?? '重写没成功', { error: true });
    await reload();
  }
  async function logout(): Promise<void> {
    if (!(await dialog({ title: '退出登录？', lines: ['住宅 IP 不受影响。'], confirm: '退出', cancel: '取消' }))) return;
    await api.invoke('account:logout');
    toast('已退出');
    await reload();
  }
  async function checkUpdate(msg: HTMLElement): Promise<void> {
    msg.replaceChildren(h('span', { class: 'spin-s' }));
    const r = await api.invoke('update:check');
    if (r.kind === 'new') { msg.replaceChildren(); showUpdate(api, r); }
    else msg.textContent = r.kind === 'latest' ? '已是最新' : '连不上网';
  }
  async function exportLog(): Promise<void> {
    const r = await api.invoke('log:export');
    if (r.ok) toast('已保存到「下载」'); else toast('没保存成', { error: true });
  }
  async function restore(): Promise<void> {
    const { lines } = await api.invoke('restore:plan');
    if (!(await dialog({ title: '一键还原？', body: h('div', {}, h('p', {}, '会删掉：'), h('ul', {}, ...(lines.length ? lines : ['（没有要删的）']).map(l => h('li', {}, l))), h('p', {}, 'Claude 与 Clash Party 保留。')),
      confirm: '还原', cancel: '取消', danger: true }))) return;
    const r = await api.invoke('restore:run');
    if (r.ok) toast('已还原'); else toast(r.reason ?? '还原没成功', { error: true });
    await reload();
  }

  function draw(): void {
    const msg = h('span', { class: 'muted' });
    const rewriteBtn = small(TID.settings.rewrite, '重写规则', () => void rewrite(rewriteBtn)) as HTMLButtonElement;
    root.replaceChildren(h('div', { 'data-testid': TID.settings.root }, h('h1', {}, '设置'),
      h('div', { class: 'panel' }, h('div', { class: 'ft' }, '守卫'),
        row('状态', [h('span', { class: s.blocked ? 'tag off' : 'tag', 'data-testid': TID.settings.guardState }, s.blocked ? '拦截中' : '运行中')], '后台常驻，窗口关了也在；IP 不对就关掉 Claude'),
        row('锁定 IP', [h('span', { class: 'mono', 'data-testid': TID.settings.lockedIp }, s.lockedIp ?? '—')], 'Claude 只能用这个 IP'),
        row('时区检查', [sw(TID.settings.tzGate, s.tzGate, async () => { await api.invoke('settings:set', { key: 'tzGate', value: !s.tzGate }); toast(s.tzGate ? '已关闭' : '已开启'); await reload(); })], '时区和 IP 所在地不一致时，不让 Claude 启动'),
        row('防直连', [sw(TID.settings.netguard, s.netguard, () => void netguard())], '代理断了，Claude 也不会用真实 IP 连出去'),
        row('拦截记录', [small(TID.settings.kills, '查看', () => void kills())])),
      h('div', { class: 'panel' }, h('div', { class: 'ft' }, '通用'),
        row('开机自启', [sw(TID.settings.autostart, s.autostart, async () => { await api.invoke('settings:set', { key: 'autostart', value: !s.autostart }); toast(s.autostart ? '已关闭' : '已开启'); await reload(); })]),
        row('AI skill', [small(TID.settings.skill, '复制安装提示词', () => void skill())], '装进 Codex 等 AI 后，可以直接让 AI 帮你检查、修复、续费'),
        s.shopOrder ? row('自动续费', [s.autoRenew ? h('span', { class: 'tag', 'data-testid': TID.settings.autoRenew }, '已开') : small(TID.settings.autoRenew, '打开', () => void api.invoke('shop:open', { item: 'order' }))], '住宅 IP 到期自动续上，IP 不换，风控概率更低') : null,
        row('Clash', [h('span', { class: 'muted' }, s.clashRunning ? '已连接' : '未运行'), rewriteBtn], '重写 Claude 的分流规则；会先暂停 Claude，核对通过再放行'),
        row('账号', s.loggedIn
          ? [h('span', { class: 'muted' }, '已登录'), small(TID.settings.account, '退出', () => void logout())]
          : [small(TID.settings.account, '登录', () => void api.invoke('shop:open', { item: 'login' }), ' primary')], 'HumansLive 账号，用于买和续费住宅 IP')),
      h('div', { class: 'panel' }, h('div', { class: 'ft' }, '关于'),
        row(`版本 ${s.version}`, [msg, small(TID.settings.update, '检查更新', () => void checkUpdate(msg))]),
        row('日志', [small(TID.settings.log, '导出', () => void exportLog())], '出问题时发给我们，不含密码'),
        row('还原', [small(TID.settings.restore, '还原', () => void restore(), ' danger')], '删掉 ClaudeBuddy 加的规则和守卫，Claude 和 Clash 保留'))));
  }
  draw();
};
