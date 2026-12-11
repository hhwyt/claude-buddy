// H-01 去社群咨询: a grey link wherever something went wrong. It copies the check results and the log (secrets masked,
// by the main process and once more here), then the shell goes to 社群 (claudebuddy:help).
import { h } from '../dom.js';
import { TID } from '../testids.js';
import type { BuddyApi } from '../api.js';

const CHAT_SVG = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4h12a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 16 14H9l-4 3v-3H4a1.5 1.5 0 0 1-1.5-1.5v-7A1.5 1.5 0 0 1 4 4Z"/></svg>';

/** Second line of defense: anything token- or password-shaped is masked again */
export function maskSecrets(text: string): string {
  return text
    .replace(/(Bearer\s+|Guest\s+)[A-Za-z0-9._~+/=-]{6,}/g, '$1••••')
    .replace(/((?:password|token|secret|api[_-]?key)["']?\s*[:=]\s*["']?)[^\s"',&}]{4,}/gi, '$1••••')
    .replace(/(https:\/\/[^\s?#]+)\?\S+/g, '$1?••••');
}

/** Copies the report; true when the clipboard took it */
export async function copyReport(api: BuddyApi): Promise<boolean> {
  try {
    const { text } = await api.invoke('help:report');
    await navigator.clipboard.writeText(maskSecrets(text));
    return true;
  } catch { return false; }
}

export function helpLink(): HTMLButtonElement {
  const icon = h('span', { 'aria-hidden': 'true' });
  icon.innerHTML = CHAT_SVG;
  return h('button', { class: 'help-link', type: 'button', 'data-testid': TID.help, onclick: () => window.dispatchEvent(new CustomEvent('claudebuddy:help')) }, icon, '去社群咨询');
}
