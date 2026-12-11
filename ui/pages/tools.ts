// 工具 (T-01..T-04): Claude 环境检测 (default) and IP 纯净度检测 (any IP).
import type { CheckRowView, PurityView } from '../../electron/main/ipc-contract.js';
import { tip } from '../components/tip.js';
import { toast } from '../components/toast.js';
import { h } from '../dom.js';
import { TID } from '../testids.js';
import { aiFix, runFix } from './protect.js';
import type { Page, PageContext } from './types.js';

const MARK: Record<string, string> = { ok: '✓', risk: '!', bad: '✕', info: 'i', wait: '' };
const LABEL: Record<string, string> = { claude: 'Claude 出口', clash: 'Clash', group: '代理组', browserLang: '浏览器', sysLang: '系统' };
const badge = (status: string) => h('span', { class: `badge b-${status}`, 'aria-label': status }, MARK[status] ?? '');

function row(ctx: PageContext, r: CheckRowView, spinning: boolean): HTMLElement {
  return h('div', { class: 'kv', 'data-testid': TID.tools.row, 'data-id': r.id, 'data-status': spinning ? 'spin' : r.status },
    h('span', { class: 'k' }, LABEL[r.id] ?? r.label, tip(r.tip)),
    h('span', { class: 'v' }, spinning ? '' : r.value),
    spinning ? h('span', { class: 'badge b-spin' }) : badge(r.status),
    !spinning && r.fix ? h('button', { class: 'btn small', type: 'button', 'data-testid': TID.tools.fix, onclick: () => void runFix(ctx, r.fix!, '改时区') }, '修复') : null);
}

/** T-01 purity ring: an SVG circle (no gradients) */
function gauge(purity: number | null, word: string): HTMLElement {
  const R = 52, C = 2 * Math.PI * R;
  const p = purity ?? 0;
  const tone = purity === null ? '' : p >= 80 ? '' : p >= 50 ? ' g-risk' : ' g-bad';
  const el = h('div', { class: `gauge${tone}`, 'data-testid': TID.tools.gauge });
  el.innerHTML = `<svg viewBox="0 0 112 112"><circle class="track" cx="56" cy="56" r="${R}" fill="none" stroke-width="4"/><circle class="arc" cx="56" cy="56" r="${R}" fill="none" stroke-width="4" stroke-linecap="round" stroke-dasharray="${(C * p) / 100} ${C}"/></svg>`;
  el.append(h('div', {}, h('b', {}, purity === null ? '--' : String(purity)), h('span', {}, word)));
  return el;
}

export const renderTools: Page = async ctx => {
  let tab: 'env' | 'pure' = 'env';
  let rows: CheckRowView[] = (await ctx.api.invoke('protect:get')).rows;
  let checking = false;
  let done = 0;
  let purity: PurityView | null = null;
  let queryIp = '';
  let gone = false;

  const tabs = () => h('div', { class: 'tabs', role: 'tablist' },
    h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': String(tab === 'env'), 'data-testid': TID.tools.tabEnv, onclick: () => { tab = 'env'; draw(); } }, 'Claude 环境检测'),
    h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': String(tab === 'pure'), 'data-testid': TID.tools.tabPure, onclick: () => { tab = 'pure'; draw(); if (!purity) void queryPurity(); } }, 'IP 纯净度检测'));
  const runButton = (onclick: () => void) => h('button', { class: 'btn primary', type: 'button', 'data-testid': TID.tools.run, disabled: checking, onclick }, checking ? '检测中' : '重新检测');

  async function runChecks(): Promise<void> {
    checking = true; done = 0; draw();
    const r = await ctx.api.invoke('checks:run').catch(() => null);
    checking = false;
    if (r) rows = r.rows;
    if (!gone) draw();
  }
  async function queryPurity(ip?: string): Promise<void> {
    checking = true; draw();
    purity = await ctx.api.invoke('purity:query', ip ? { ip } : {});
    checking = false;
    if (!purity.ok) toast(purity.reason ?? '没查到', { error: true });
    if (!gone) draw();
  }

  function draw(): void {
    if (tab === 'env') {
      const bad = rows.filter(r => r.status === 'bad').length;
      const spinning = (i: number) => checking && i >= Math.floor((done / 7) * rows.length);
      ctx.root.replaceChildren(h('div', { 'data-testid': TID.tools.root }, h('h1', {}, '工具'), tabs(),
        h('div', { class: 'tool-head' },
          h('div', { class: 'txt' },
            h('b', { class: `t-head ${checking ? '' : bad ? 'bad' : 'ok'}`, 'data-testid': TID.tools.head }, checking ? '检测中' : !rows.length ? '还没测' : bad ? `${bad} 项异常` : '全部通过'),
            h('span', { class: 't-count mono' }, checking || !rows.length ? '' : `${rows.length - bad}/${rows.length}`)),
          !checking && bad ? h('button', { class: 'btn', type: 'button', 'data-testid': TID.tools.aiFix, onclick: () => void aiFix(ctx) }, '交给 AI 修复') : null,
          runButton(() => void runChecks())),
        rows.length ? h('div', { class: 'tool-list' }, ...rows.map((r, i) => row(ctx, r, spinning(i)))) : null));
      return;
    }
    const input = h('input', { class: 'field', 'data-testid': TID.tools.ipInput, placeholder: '查其他 IP', value: queryIp }) as HTMLInputElement;
    const query = () => {
      const v = input.value.trim();
      if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(v)) { toast('IP 格式不对'); return; }
      queryIp = v;
      void queryPurity(v);
    };
    input.addEventListener('keydown', e => { if ((e as KeyboardEvent).key === 'Enter') query(); });
    ctx.root.replaceChildren(h('div', { 'data-testid': TID.tools.root }, h('h1', {}, '工具'), tabs(),
      h('div', { class: 'ipq' }, input, h('button', { class: 'btn', type: 'button', 'data-testid': TID.tools.query, onclick: query }, '查询'),
        queryIp ? h('button', { class: 'lnk', type: 'button', 'data-testid': TID.tools.mine, onclick: () => { queryIp = ''; void queryPurity(); } }, '查我的 IP') : null),
      h('div', { class: 'tool-head' }, gauge(checking ? null : purity?.purity ?? null, checking ? '' : purity?.word ?? ''), h('div', { class: 'txt' }),
        runButton(() => void queryPurity(queryIp || undefined))),
      purity?.rows.length ? h('div', { class: 'tool-list' }, ...purity.rows.map(r => h('div', { class: 'kv', 'data-testid': TID.tools.row },
        h('span', { class: 'k' }, r.label, tip(r.tip || undefined)), h('span', { class: 'v' }, r.value), badge(r.status)))) : null));
  }

  const off = ctx.api.on('checking', p => { done = p.done; if (tab === 'env' && checking) draw(); });
  draw();
  if (!rows.length) void runChecks();
  return () => { gone = true; off(); };
};
