// B-01: the bar above the right-side browser (back, reload, read-only address, ✕). The page itself is drawn by the
// main process; this follows its `browser` event and moves the page out of the panel's way.
import type { BuddyApi, IpcEvents } from '../../electron/main/ipc-contract.js';
import { h } from '../dom.js';
import { TID } from '../testids.js';

export function mountBrowser(api: BuddyApi, root: HTMLElement): void {
  const host = h('div', { class: 'browser-host' });
  root.append(host);
  const btn = (testid: string, label: string, text: string, onclick: () => void, disabled = false) =>
    h('button', { class: 'browser-btn', type: 'button', title: label, 'aria-label': label, 'data-testid': testid, disabled, onclick }, text);
  const render = (s: IpcEvents['browser']) => {
    root.classList.toggle('browser-expanded', s.open);
    root.style.setProperty('--browser-width', `${s.width}px`);
    if (!s.open) { host.replaceChildren(); return; }
    host.replaceChildren(h('div', { class: 'browser-panel', 'data-testid': TID.browser.panel },
      h('div', { class: 'browser-panel-bar' },
        btn(TID.browser.back, '后退', '‹', () => void api.invoke('browser:back'), !s.canGoBack),
        btn(TID.browser.reload, '刷新', '↻', () => void api.invoke('browser:reload')),
        h('input', { class: 'browser-panel-address', 'data-testid': TID.browser.address, readonly: true, value: s.url, 'aria-label': '地址' }),
        btn(TID.browser.close, '关闭', '✕', () => void api.invoke('browser:close')))));
  };
  api.on('browser', render);
}
