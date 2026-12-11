// H-02: a one-line toast; errors are a white card with a red ✕, 8 seconds, and 去社群咨询, in plain words.
import { h } from '../dom.js';
import { TID } from '../testids.js';
import { helpLink } from './help.js';

export function toast(text: string, opts: { error?: boolean; ms?: number } = {}): HTMLElement {
  clearToasts();
  const children: (Node | string)[] = opts.error
    ? [h('span', { class: 'toast-x', 'aria-hidden': 'true' }, '✕'), h('span', { class: 'msg' }, text), helpLink()]
    : [text];
  const el = h('div', { class: opts.error ? 'toast error' : 'toast', 'data-testid': TID.toast, role: 'status' }, ...children);
  document.body.append(el);
  setTimeout(() => el.remove(), opts.ms ?? (opts.error ? 8000 : 2600));
  return el;
}

export function clearToasts(): void {
  for (const el of document.querySelectorAll(`[data-testid="${TID.toast}"]`)) el.remove();
}
