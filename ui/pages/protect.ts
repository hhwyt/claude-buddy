// 保护 (P-01..P-06) and, before setup, 开始 (S-01..S-03).
import type { ProtectPageView } from '../../electron/main/ipc-contract.js';
import { dialog } from '../components/dialog.js';
import { tip } from '../components/tip.js';
import { toast } from '../components/toast.js';
import { h } from '../dom.js';
import { TID } from '../testids.js';
import type { Page, PageContext } from './types.js';

export const START_POLL_MS = 3000;

/** 「12d 04:31:08」 */
export function uptime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(s / 86400)}d ${pad(Math.floor((s % 86400) / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

async function copy(text: string): Promise<void> {
  try { await navigator.clipboard.writeText(text); } catch { /* the toast still says what to do */ }
}

/** S-01..S-03: one prompt to paste into another AI; then wait for the AI to finish, checking every 3 s */
function renderStart(ctx: PageContext, prompt: string, onConfigured: () => void): () => void {
  let waiting = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  const wait = h('p', { class: 'ob-wait', 'data-testid': TID.start.wait, hidden: true }, h('span', { class: 'spin-s' }), '等 AI 配好…');
  const button = h('button', { class: 'btn primary', type: 'button', 'data-testid': TID.start.copy, onclick: async () => {
    await copy(prompt);
    toast('已复制，粘给 Codex 等其他 AI');
    button.textContent = '再复制一次';
    if (waiting) return;
    waiting = true;
    wait.hidden = false;
    timer = setInterval(async () => {
      const r = await ctx.api.invoke('start:poll').catch(() => ({ configured: false }));
      if (r.configured) { clearInterval(timer); onConfigured(); }
    }, START_POLL_MS);
  } }, '复制');
  ctx.root.replaceChildren(h('div', { class: 'ob', 'data-testid': TID.start.root },
    h('h1', {}, '开始'),
    h('p', { class: 'ob-lead' }, '把这段话粘给 Codex 等其他 AI', tip('配好之前别用 Claude，它会走真实 IP')),
    h('div', { class: 'ob-prompt' }, h('code', { 'data-testid': TID.start.prompt }, prompt), button),
    wait));
  return () => clearInterval(timer);
}

const NUDGE: Record<NonNullable<ProtectPageView['nudge']>, { text: string; tip: string; go: string }> = {
  rotating: { text: '线路 IP 在变', tip: '近 30 天 IP 个数：1 个通过，2–6 个有风险，7 个以上异常', go: '去商城' },
  datacenter: { text: '换成住宅 IP', tip: '机房 IP 容易被标记，住宅 IP 更稳', go: '去商城' },
  autorenew: { text: '打开自动续费', tip: 'IP 不换，风控概率更低', go: '打开' },
};

export async function aiFix(ctx: PageContext): Promise<void> {
  const { text } = await ctx.api.invoke('aifix:prompt');
  const ok = await dialog({ title: '交给 AI 修复', confirm: '复制', cancel: '关闭', wide: true, body: h('pre', { class: 'ai-prompt', 'data-testid': TID.aiFix.text }, text) });
  if (ok) { await copy(text); toast('已复制，粘贴给你的 AI'); }
}

/** F-01: a fix that changes Clash or the system asks first (the dialog says what will happen) */
export async function runFix(ctx: PageContext, kind: 'clash' | 'node' | 'dns' | 'tz' | 'netguard', label: string): Promise<void> {
  const confirm: Record<string, { title: string; lines: string[]; confirm: string } | null> = {
    clash: null,
    node: { title: '改回住宅节点？', lines: ['会先关掉 Claude，改完核对通过再放行。'], confirm: '修复' },
    dns: { title: '修复 DNS？', lines: ['要退出再打开 Clash Party，会断网几秒；会先关掉 Claude。'], confirm: '修复' },
    tz: { title: `${label}？`, lines: ['需要输入电脑密码。'], confirm: '修改' },
    netguard: { title: '打开防直连？', lines: ['需要输入电脑密码。'], confirm: '打开' },
  };
  const c = confirm[kind];
  if (c && !(await dialog({ ...c, cancel: '取消' }))) return;
  toast(kind === 'clash' ? '正在打开 Clash Party' : '正在修复');
  const r = await ctx.api.invoke('fix:run', { kind });
  if (r.ok) toast('已修复'); else toast(r.reason ?? '修复没成功，再试一次', { error: true });
}

export const renderProtect: Page = async ctx => {
  const state = await ctx.api.invoke('app:state');
  let cleanup: (() => void) | null = null;
  let ticker: ReturnType<typeof setInterval> | undefined;
  let checking = false;
  let view: ProtectPageView | null = null;

  let gone = false;
  const draw = () => {
    if (!view || gone) return;
    clearInterval(ticker);
    const v = view;
    const st = checking ? 'checking' : v.view.state;
    const word = checking ? 'SCANNING' : v.view.word;
    const metric = (label: string, testid: string, value: string) => h('div', {}, h('span', {}, label), h('b', { class: 'mono', 'data-testid': testid }, value));
    const locked = metric('已锁定', TID.protect.locked, v.lockedSince === null ? '—' : uptime(Date.now() - v.lockedSince));
    const actions: HTMLElement[] = [];
    if (!checking && v.view.state !== 'ok' && !v.view.rotating) {
      if (v.view.fix) {
        actions.push(h('button', { class: 'btn primary', type: 'button', 'data-testid': TID.protect.fix, onclick: () => void runFix(ctx, v.view.fix!.kind, v.view.fix!.label) }, v.view.fix.label));
        actions.push(h('button', { class: 'btn', type: 'button', 'data-testid': TID.protect.aiFix, onclick: () => void aiFix(ctx) }, '交给 AI 修复'));
      } else if (v.shopOrder && v.daysLeft !== null && v.daysLeft <= 3) {
        actions.push(h('button', { class: 'btn primary', type: 'button', 'data-testid': TID.protect.renew, onclick: () => void ctx.api.invoke('shop:open', { item: 'renew' }) }, '续费'));
      } else {
        actions.push(h('button', { class: 'btn', type: 'button', 'data-testid': TID.protect.aiFix, onclick: () => void aiFix(ctx) }, '交给 AI 修复'));
      }
    }
    const n = v.nudge && !checking ? NUDGE[v.nudge] : null;
    const nudge = n ? h('div', { class: 'nudge', 'data-testid': TID.protect.nudge },
      h('span', { class: 'nudge-ico', 'aria-hidden': 'true' }, '!'),
      h('span', { class: 'nudge-t' }, n.text, tip(n.tip)),
      h('button', { class: 'nudge-go', type: 'button', 'data-testid': TID.protect.nudgeGo, onclick: () => {
        if (v.nudge === 'autorenew') void ctx.api.invoke('shop:open', { item: 'order' });
        else ctx.go('shop', { highlight: 'ip' });
      } }, n.go),
      h('button', { class: 'nudge-x', type: 'button', 'aria-label': '关闭', 'data-testid': TID.protect.nudgeClose, onclick: async () => { await ctx.api.invoke('nudge:close'); view = { ...v, nudge: null }; draw(); } }, '✕')) : null;
    const days = v.shopOrder && v.daysLeft !== null && !v.view.rotating
      ? h('div', { class: 'ip-line' },
        h('span', { class: v.daysLeft <= 3 ? 'warn' : '', 'data-testid': TID.protect.days }, v.daysLeft < 0 ? '已到期' : `剩 ${v.daysLeft} 天`),
        actions.some(a => a.dataset.testid === TID.protect.renew) ? null
          : h('button', { class: 'lnk', type: 'button', 'data-testid': TID.protect.renewLink, onclick: () => void ctx.api.invoke('shop:open', { item: 'renew' }) }, '续费'))
      : null;
    const body = h('div', { class: `hard s-${st}`, 'data-testid': TID.protect.root },
      h('div', { class: checking ? 'radar fast' : 'radar', 'data-testid': TID.protect.radar, 'aria-hidden': 'true' },
        h('i', { class: 'r1' }), h('i', { class: 'r2' }), h('i', { class: 'r3' }), h('i', { class: 'cross-x' }), h('i', { class: 'cross-y' }), h('i', { class: 'sweep' }), h('i', { class: 'dot' })),
      h('b', { class: 'mono h-word', 'data-testid': TID.protect.word }, word),
      !checking && v.view.state !== 'ok' ? h('div', { class: 'h-msg', 'data-testid': TID.protect.line }, v.view.title === '已拦截' ? `已拦截 · ${v.view.line}` : v.view.line || v.view.title) : null,
      actions.length ? h('div', { class: 'h-act' }, ...actions) : null,
      h('div', { class: 'h-metrics', 'data-testid': TID.protect.metrics },
        metric('IP', TID.protect.ip, v.ip ?? '—'), locked,
        metric('延迟', TID.protect.latency, checking || v.latencyMs === null ? '—' : `${v.latencyMs}ms`),
        metric('纯净度', TID.protect.purity, v.purity === null ? '—' : String(v.purity))),
      days);
    ctx.root.replaceChildren(...(nudge ? [nudge, body] : [body]));
    if (v.lockedSince !== null) ticker = setInterval(() => { locked.querySelector('b')!.textContent = uptime(Date.now() - v.lockedSince!); }, 1000);
  };

  let shown = false;
  const show = async () => {
    shown = true;
    view = await ctx.api.invoke('protect:get');
    draw();
    checking = true;
    draw();
    const r = await ctx.api.invoke('checks:run').catch(() => null);
    checking = false;
    if (r) view = r.page;
    draw();
  };

  // Before setup the 开始 page stays until the AI is done, whatever the guard reports meanwhile
  const offProtect = ctx.api.on('protect', p => { if (!shown) return; view = p; if (!checking) draw(); });
  if (state.configured) { view = await ctx.api.invoke('protect:get'); draw(); void show(); }
  else cleanup = renderStart(ctx, state.setupPrompt, () => { cleanup = null; void show(); });
  return () => { gone = true; cleanup?.(); clearInterval(ticker); offProtect(); };
};
