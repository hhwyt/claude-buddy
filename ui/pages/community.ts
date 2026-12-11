// 社群 (C-01, C-02): the same WeChat and 小红书 codes and words as CodexBuddy. Online: the codes in the signed config;
// offline: the last ones fetched; never fetched: the ones shipped with the app.
import { h } from '../dom.js';
import { TID } from '../testids.js';
import type { Page } from './types.js';

export const BUNDLED = { wechat: 'assets/wechat-qr.png', xhs: 'assets/xhs-qr.png' };

export const renderCommunity: Page = async ({ api, root, copied }) => {
  const state = await api.invoke('app:state').catch(() => null);
  const wechat = state?.community.wechatQr ?? BUNDLED.wechat;
  const xhs = state?.community.xhsQr ?? BUNDLED.xhs;
  root.replaceChildren(h('div', { class: 'community', 'data-testid': TID.community.root }, h('h1', {}, '社群'),
    copied ? h('p', { class: 'community-copied', 'data-testid': TID.community.copied }, '✓ 检测结果已复制，加微信后粘贴发给我们') : null,
    h('div', { class: 'community-body' },
      h('div', { class: 'community-col' },
        h('p', { class: 'community-line community-top', 'aria-hidden': 'true' }, ' '),
        h('img', { class: 'community-qr', src: wechat, alt: '微信二维码', 'data-testid': TID.community.qr }),
        h('div', {}, h('p', { class: 'community-line' }, h('span', {}, '有问题？加我', h('span', { class: 'brand-wechat' }, '微信'))), h('p', { class: 'community-sub' }, '扫码加好友，拉你进交流群'))),
      h('div', { class: 'community-col' },
        h('p', { class: 'community-line' }, '关注我，和我一起用 AI 改变世界'),
        h('img', { class: 'community-qr', src: xhs, alt: '小红书二维码', 'data-testid': TID.community.xhsQr }),
        h('div', {}, h('p', { class: 'community-line' }, h('span', { class: 'xhs-chip' }, '小红书'), '黄金金不AI'), h('p', { class: 'community-sub' }, 'AI 产品 · 机器工作，人类生活'))))));
};
