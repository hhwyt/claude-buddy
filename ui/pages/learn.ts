// 封号权重 (W-01, W-02): what decides a ban, heaviest first; one line each, details in ⓘ.
import { tip } from '../components/tip.js';
import { h } from '../dom.js';
import { TID } from '../testids.js';
import { uptime } from './protect.js';
import type { Page } from './types.js';

const bar = (w: number) => { const i = h('i'); i.style.width = `${w}%`; return i; };

export const renderLearn: Page = async ({ api, root, go }) => {
  const p = await api.invoke('protect:get');
  const drift = p.view.state === 'off' && p.view.title === '已拦截' && !p.view.line.includes('时区') && !p.view.line.includes('不在美国');
  const moving = p.view.rotating || drift;
  const days = p.lockedSince === null ? null : Math.floor((Date.now() - p.lockedSince) / 86_400_000);
  const ipState = p.view.rotating ? h('span', { class: 'lw-st bad', 'data-testid': TID.learn.ipState }, `30 天换了 ${p.ip30} 个 IP`)
    : drift ? h('span', { class: 'lw-st bad', 'data-testid': TID.learn.ipState }, 'IP 变了')
      : p.ip && p.lockedSince !== null ? h('span', { class: 'lw-st', 'data-testid': TID.learn.ipState }, h('span', { class: 'mono' }, p.ip), days ? ` 已锁定 ${days} 天` : ` 已锁定 ${uptime(Date.now() - p.lockedSince).split(' ')[1]}`)
        : null;
  const rows = [
    { n: 1, k: 'IP 稳定', w: 100, line: '一直用同一个固定的住宅 IP', tip: '换 IP、用机房 IP、多人共用一个 IP，都是最重的扣分项', now: ipState,
      act: moving ? h('button', { class: 'btn small', type: 'button', 'data-testid': TID.learn.buyIp, onclick: () => go('shop', { highlight: 'ip' }) }, '买静态住宅 IP') : null },
    { n: 2, k: '支付', w: 62, line: '用自己的、和 IP 同一国家的支付方式', tip: '共用的卡、来路不明的礼品卡和账号，都会扣分', now: null,
      act: h('button', { class: 'btn small', type: 'button', 'data-testid': TID.learn.subs, onclick: () => void api.invoke('shop:open', { item: 'subs' }) }, 'Claude 会员') },
    { n: 3, k: '其他', w: 22, line: '时区、语言、DNS、WebRTC', tip: '单项影响小，ClaudeBuddy 每次都会检测', now: null,
      act: h('button', { class: 'btn small', type: 'button', 'data-testid': TID.learn.tools, onclick: () => go('tools') }, '去检测') },
  ];
  root.replaceChildren(h('div', { 'data-testid': TID.learn.root }, h('h1', {}, '封号权重'), h('div', { class: 'lw' }, ...rows.map(r =>
    h('div', { class: r.n === 3 ? 'lw-row minor' : 'lw-row', 'data-testid': TID.learn.row },
      h('span', { class: 'lw-n' }, String(r.n)),
      h('div', {}, h('div', { class: 'lw-head' }, h('b', {}, r.k), tip(r.tip), r.now),
        h('div', { class: 'lw-bar' }, bar(r.w)), h('span', { class: 'lw-line' }, r.line)),
      r.act ?? h('span'))))));
};
