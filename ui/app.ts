// The shell: sidebar (保护 with its status dot, 工具, 封号权重, 商城 with KYC, 社群, 设置), the 🌐 right-side browser,
// the update dot, the network lock (N-01) and the forced-upgrade gate (U-03). 去社群咨询 (H-01) copies the report,
// tucks a blocking dialog away while 社群 is open and puts it back when the user leaves.
import { windowApi, type BuddyApi } from './api.js';
import { mountBrowser } from './components/browser.js';
import { copyReport } from './components/help.js';
import { mountNetwork } from './components/network.js';
import { clearToasts } from './components/toast.js';
import { h } from './dom.js';
import { renderCommunity } from './pages/community.js';
import { renderLearn } from './pages/learn.js';
import { renderProtect } from './pages/protect.js';
import { renderSettings } from './pages/settings.js';
import { renderShop } from './pages/shop.js';
import { renderTools } from './pages/tools.js';
import type { GoOptions, Page, Route } from './pages/types.js';
import { showUpdate, watchUpdates } from './pages/update.js';
import { showUpgrade } from './pages/upgrade.js';
import { TID } from './testids.js';

const PAGES: Record<Route, Page> = { protect: renderProtect, tools: renderTools, learn: renderLearn, shop: renderShop, community: renderCommunity, settings: renderSettings };
const NAV: { route: Route; label: string; testid: string }[] = [
  { route: 'protect', label: '保护', testid: TID.shell.navProtect },
  { route: 'tools', label: '工具', testid: TID.shell.navTools },
  { route: 'learn', label: '封号权重', testid: TID.shell.navLearn },
  { route: 'shop', label: '商城', testid: TID.shell.navShop },
  { route: 'community', label: '社群', testid: TID.shell.navCommunity },
  { route: 'settings', label: '设置', testid: TID.shell.navSettings },
];

export interface App { go(route: Route, opts?: GoOptions): Promise<void>; route(): Route | null }

export async function createApp(root: HTMLElement, api: BuddyApi): Promise<App> {
  const state = await api.invoke('app:state');
  document.documentElement.classList.add(`os-${state.os}`);
  let current: Route | null = null;
  let cleanup: void | (() => void);
  let navigation = 0;
  const dot = h('span', { class: 'nav-dot', 'data-testid': TID.shell.navDot, 'aria-hidden': 'true' });
  const navButtons = NAV.map(n => h('button', {
    class: 'nav-item', type: 'button', 'data-testid': n.testid, 'data-route': n.route, onclick: () => { clearToasts(); void app.go(n.route); },
  }, n.label,
  ...(n.route === 'protect' ? [dot] : []),
  ...(n.route === 'shop' ? [h('sup', { class: 'nav-mark' }, 'KYC'), h('span', { class: 'nav-tip', role: 'tooltip' }, '住宅 IP · Claude KYC · Claude 会员')] : [])));
  let updateInfo: { version: string; notes: string } | null = null;
  const updateBadge = h('button', { class: 'side-update', type: 'button', 'data-testid': TID.update.badge, hidden: true, onclick: () => { if (updateInfo) showUpdate(api, updateInfo); } },
    h('span', { class: 'side-update-dot', 'aria-hidden': 'true' }), h('span', {}, '有新版本', h('small', {}, '')));
  const side = h('aside', { class: 'side', 'data-testid': TID.shell.side },
    h('div', { class: 'brand' }, h('img', { src: 'assets/icon.svg', width: 24, height: 24, alt: '' }), h('span', {}, 'ClaudeBuddy')),
    h('nav', {}, ...navButtons), updateBadge,
    h('div', { class: 'side-foot', 'data-testid': TID.shell.version }, `ClaudeBuddy ${state.version}`));
  const page = h('section', { class: 'page', 'data-testid': TID.shell.main });
  const top = h('header', { class: 'top' },
    h('button', { class: 'icon-btn', type: 'button', title: '右侧浏览器', 'aria-label': '右侧浏览器', 'data-testid': TID.shell.browser, onclick: () => void api.invoke('browser:show') }, '🌐'));
  const shell = h('div', { class: 'shell' }, side, h('main', { class: 'main' }, top, page));
  root.replaceChildren(shell);
  let required = state.upgradeRequired;
  const network = mountNetwork(api, root, locked => { shell.inert = locked || !!required; });

  // ---------- gates (N-01, U-03) and 去社群咨询 (H-01) ----------
  let gate: HTMLElement | null = null;
  const syncGate = () => {
    const want = required ? `required:${required.version}` : '';
    if ((gate?.dataset.key ?? '') === want) return;
    gate?.dispatchEvent(new Event('dispose'));
    gate?.remove();
    gate = null;
    shell.inert = !!required || network.locked();
    if (required) {
      clearToasts();
      void api.invoke('browser:close');
      gate = showUpgrade(api, required, state.os);
      gate.dataset.key = want;
    }
  };
  api.on('upgradeRequired', info => { required = info; syncGate(); });
  let tucked: HTMLElement[] = [];
  const tuck = () => {
    tucked = [gate, network.locked() ? network.el : null].filter((x): x is HTMLElement => !!x && !x.hidden);
    for (const el of tucked) el.hidden = true;
    shell.inert = false;
  };
  const untuck = () => {
    for (const el of tucked) el.hidden = false;
    if (tucked.length) shell.inert = true;
    tucked = [];
  };
  window.addEventListener('claudebuddy:help', () => {
    void (async () => {
      const copied = await copyReport(api);
      clearToasts();
      document.querySelectorAll('.scrim:not(.version-gate):not(.network-gate)').forEach(el => el.remove());
      tuck();
      await app.go('community', { copied });
    })();
  });

  const paintDot = (s: string) => { dot.className = `nav-dot s-${s}`; };
  api.on('protect', p => paintDot(p.view.state));
  void api.invoke('protect:get').then(p => { if (p.rows.length) paintDot(p.view.state); }).catch(() => undefined);

  const app: App = {
    async go(route, opts) {
      if (route !== 'community') untuck();
      if (typeof cleanup === 'function') cleanup();
      current = route;
      for (const b of navButtons) {
        if (b.dataset.route === route) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      }
      page.scrollTop = 0;
      const ticket = ++navigation;
      const done = await PAGES[route]({ api, root: page, go: (r, o) => { void app.go(r, o); }, copied: opts?.copied, highlight: opts?.highlight, os: state.os });
      // the user moved on while this page was still opening: it stops at once
      if (ticket !== navigation) { if (typeof done === 'function') done(); return; }
      cleanup = done;
    },
    route: () => current,
  };
  api.on('configured', () => { if (current === 'protect') void app.go('protect'); });
  watchUpdates(api, info => {
    updateInfo = info;
    updateBadge.querySelector('small')!.textContent = info.version;
    updateBadge.hidden = false;
  });
  mountBrowser(api, root);
  syncGate();
  await app.go('protect');
  void network.check();
  return app;
}

if (typeof window !== 'undefined' && window.buddy) void createApp(document.getElementById('app')!, windowApi());
