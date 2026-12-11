// A confirm dialog: title, lines or a body, one primary and an optional secondary button. Resolves true on confirm.
import { h } from '../dom.js';
import { TID } from '../testids.js';

export interface DialogOptions { title: string; lines?: string[]; body?: HTMLElement; confirm: string; cancel?: string; danger?: boolean; wide?: boolean }

export function dialog(opts: DialogOptions): Promise<boolean> {
  return new Promise(resolve => {
    const close = (value: boolean) => { scrim.remove(); document.removeEventListener('keydown', onKey); resolve(value); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(false); };
    const box = h('div', { class: opts.wide ? 'dialog wide' : 'dialog', role: 'dialog', 'aria-modal': 'true', 'data-testid': TID.dialog.root },
      h('h2', {}, opts.title),
      ...(opts.lines ?? []).map(l => h('p', {}, l)),
      opts.body ?? null,
      h('div', { class: 'row' },
        opts.cancel ? h('button', { class: 'btn', type: 'button', 'data-testid': TID.dialog.cancel, onclick: () => close(false) }, opts.cancel) : null,
        h('button', { class: opts.danger ? 'btn primary danger' : 'btn primary', type: 'button', 'data-testid': TID.dialog.confirm, onclick: () => close(true) }, opts.confirm)));
    const scrim = h('div', { class: 'scrim', onclick: (e: Event) => { if (e.target === scrim) close(false); } }, box);
    document.addEventListener('keydown', onKey);
    document.body.append(scrim);
  });
}
