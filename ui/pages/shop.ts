// 商城 (M-01, M-02, P-05): three cards side by side, no prices; each opens the shop page in the right-side browser.
// The main process holds the links (signed config) and adds utm_source and the version.
import { h } from '../dom.js';
import { TID } from '../testids.js';
import type { Page } from './types.js';

const SVG = {
  shield: '<svg viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>',
  id: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.6-1.6 1.7-2.4 3-2.4s2.4.8 3 2.4M15 10h3M15 13h3"/></svg>',
  claude: '<svg class="claude" viewBox="0 0 24 24"><path d="M12 2l1.6 7.2L20.5 5l-4.4 6.4L23 12l-6.9.6 4.4 6.4-6.9-4.2L12 22l-1.6-7.2L3.5 19l4.4-6.4L1 12l6.9-.6L3.5 5l6.9 4.2z"/></svg>',
  out: '<svg viewBox="0 0 24 24"><path d="M7 17L17 7M8 7h9v9"/></svg>',
};
const svg = (cls: string, markup: string) => { const el = h('span', { class: cls }); el.innerHTML = markup; return el; };

export const SHOP_ENTRIES = [
  { item: 'ip', testid: TID.shop.ip, icon: 'shield', dark: true, name: '静态住宅 IP', tags: ['防 Claude 封号', '黄金金同款'], sub: '独享、固定不变' },
  { item: 'kyc', testid: TID.shop.kyc, icon: 'id', dark: false, name: 'Claude KYC', tags: ['新'], sub: 'Claude 身份验证' },
  { item: 'subs', testid: TID.shop.subs, icon: 'claude', dark: false, name: 'Claude 会员', tags: [], sub: '官方订阅 Pro / Max' },
] as const;

export const renderShop: Page = ({ api, root, highlight }) => {
  root.replaceChildren(h('div', { 'data-testid': TID.shop.root }, h('h1', {}, '商城'),
    h('p', { class: 'shop-lead' }, '微信 / 支付宝付款，付完自动发货'),
    h('div', { class: 'shop-grid' }, ...SHOP_ENTRIES.map(e =>
      h('button', { class: highlight === e.item ? 'shop-card flash' : 'shop-card', type: 'button', 'data-testid': e.testid, onclick: () => void api.invoke('shop:open', { item: e.item }) },
        svg(e.dark ? 'shop-card-icon dark' : 'shop-card-icon', SVG[e.icon]), svg('shop-card-arrow', SVG.out),
        h('b', {}, e.name),
        e.tags.length ? h('span', { class: 'shop-card-tags' }, ...e.tags.map(t => h('span', { class: 'shop-card-tag' }, t))) : null,
        h('span', { class: 'shop-card-sub' }, e.sub))))));
};
