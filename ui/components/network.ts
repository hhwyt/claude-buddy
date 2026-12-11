// N-01: ClaudeBuddy needs the network. The check runs behind the page each time it opens; when it fails, or the signed
// version config cannot be fetched, 「网络问题」 covers the page with only 去社群咨询 and 重试 (and checks again every
// few seconds by itself).
import type { BuddyApi } from '../api.js';
import { h } from '../dom.js';
import { TID } from '../testids.js';
import { helpLink } from './help.js';

export const NETWORK_RETRY_MS = 3000;

export interface NetworkLock { check(): Promise<boolean>; locked(): boolean; el: HTMLElement }

export function mountNetwork(api: BuddyApi, root: HTMLElement, onChange: (locked: boolean) => void): NetworkLock {
  let locked = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let pending: Promise<boolean> | null = null;
  const screen = h('div', { class: 'scrim network-gate', 'data-testid': TID.network.root });
  screen.hidden = true;
  root.append(screen);
  const retry = h('button', { class: 'btn primary', type: 'button', 'data-testid': TID.network.retry, onclick: () => {
    retry.disabled = true;
    retry.replaceChildren(h('span', { class: 'network-retry-spin', 'aria-hidden': 'true' }), '重试');
    void check();
  } }, '重试');
  screen.append(h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true' },
    h('div', { class: 'dialog-icon' }, '!'), h('h2', {}, '网络问题'), h('p', {}, '请检查网络后重试。'), h('div', { class: 'row' }, helpLink(), retry)));

  function check(): Promise<boolean> {
    pending ??= api.invoke('network:check').then(r => r.ok === true, () => false)
      .then(async ok => ok && (await api.invoke('update:check').then(u => u.kind !== 'offline', () => false))).then(ok => {
      pending = null;
      retry.disabled = false;
      retry.replaceChildren('重试');
      if (ok) { if (locked) { locked = false; clearInterval(timer); screen.hidden = true; onChange(false); } }
      else if (!locked) { locked = true; screen.hidden = false; onChange(true); clearInterval(timer); timer = setInterval(() => void check(), NETWORK_RETRY_MS); }
      return ok;
    });
    return pending;
  }
  api.on('network', state => { if (state === 'offline' && !locked) void check(); });
  api.on('versionStatus', status => { if (status === 'offline' && !locked) void check(); });
  return { check, locked: () => locked, el: screen };
}
