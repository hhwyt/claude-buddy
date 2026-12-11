// U-02 普通更新: the sidebar's small orange dot opens this; 改了什么 + 稍后 / 立即更新 → 下载 → 重启. Never pops up by itself.
import type { BuddyApi } from '../api.js';
import { toast } from '../components/toast.js';
import { h } from '../dom.js';
import { TID } from '../testids.js';

export function showUpdate(api: BuddyApi, info: { version: string; notes: string }): HTMLElement {
  document.querySelector(`[data-testid="${TID.update.root}"]`)?.closest('.scrim')?.remove();
  const notes = info.notes.split('\n').map(l => l.trim()).filter(Boolean);
  const title = h('h2', {}, `有新版本 ${info.version}`);
  const list = h('ul', {}, ...notes.map(n => h('li', {}, n)));
  const progress = h('progress', { max: 100, value: 0, 'data-testid': TID.update.progress, hidden: true }) as HTMLProgressElement;
  const close = () => { off(); scrim.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) close(); };
  let busy = false;
  let ready = false;
  const later = h('button', { class: 'btn', type: 'button', 'data-testid': TID.update.later, onclick: () => { void api.invoke('update:dismiss', { version: info.version }); close(); } }, '稍后');
  const now = h('button', { class: 'btn primary', type: 'button', 'data-testid': TID.update.now, onclick: () => void install() }, '立即更新') as HTMLButtonElement;
  const box = h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'data-testid': TID.update.root }, title, list, progress, h('div', { class: 'row' }, later, now));
  const scrim = h('div', { class: 'scrim', onclick: (e: Event) => { if (e.target === scrim && !busy) close(); } }, box);
  const off = api.on('step', s => {
    if (s.flow !== 'update') return;
    const m = /(\d{1,3})%/.exec(s.text);
    if (m) progress.value = Math.min(100, Number(m[1]));
  });
  async function install(): Promise<void> {
    if (ready) { void api.invoke('update:install'); return; }
    busy = true; now.disabled = true; later.hidden = true; list.hidden = true; progress.hidden = false;
    title.textContent = `正在下载 ${info.version}`;
    now.textContent = '正在下载';
    const r = await api.invoke('update:install');
    busy = false;
    if (!r.ok) { close(); toast(r.reason ?? '没更新成功，稍后再试', { error: true }); return; }
    ready = true;
    progress.hidden = true;
    title.textContent = '下载好了';
    now.disabled = false; now.textContent = '重启'; later.hidden = false;
  }
  document.addEventListener('keydown', onKey);
  document.body.append(scrim);
  return box;
}

/** U-02: the main process announces a new version; this only lights the dot */
export function watchUpdates(api: BuddyApi, onNew: (info: { version: string; notes: string }) => void): void {
  api.on('update', onNew);
  void api.invoke('update:check').then(r => { if (r?.kind === 'new') onNew(r); }).catch(() => undefined);
}
