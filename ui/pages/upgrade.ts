// U-03 强制升级: covers only ClaudeBuddy's window (Claude keeps working, the guard keeps guarding). 立即升级 downloads
// (only what changed, resumable); a failure says why in plain words with 去社群咨询, 本次先跳过 and 重试 (U-04).
import type { BuddyApi } from '../api.js';
import type { UpgradeRequiredView } from '../../electron/main/ipc-contract.js';
import { helpLink } from '../components/help.js';
import { h } from '../dom.js';
import { TID } from '../testids.js';

export function showUpgrade(api: BuddyApi, info: UpgradeRequiredView, os: 'mac' | 'win'): HTMLElement {
  const title = h('h2', {}, '升级后继续使用');
  const message = h('p', {}, `请升级到 ${info.version}`);
  const progress = h('progress', { max: 100, value: 0, 'data-testid': TID.upgrade.progress, hidden: true }) as HTMLProgressElement;
  const help = helpLink();
  help.hidden = true;
  const skip = h('button', { class: 'btn', type: 'button', 'data-testid': TID.upgrade.skip, hidden: true, onclick: () => void api.invoke('upgrade:skip') }, '本次先跳过');
  const now = h('button', { class: 'btn primary', type: 'button', 'data-testid': TID.upgrade.download }, '立即升级') as HTMLButtonElement;
  const scrim = h('div', { class: 'scrim version-gate', 'data-testid': TID.upgrade.root },
    h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true' }, title, message, progress, h('div', { class: 'row' }, help, skip, now)));
  const off = api.on('step', e => {
    if (e.flow !== 'upgrade') return;
    const m = /(\d{1,3})%/.exec(e.text);
    if (m) progress.value = Math.min(100, Number(m[1]));
  });
  let busy = false;
  now.onclick = async () => {
    if (busy) return;
    busy = true; now.disabled = true; help.hidden = true; skip.hidden = true;
    title.textContent = `正在下载 ${info.version}`; message.textContent = ''; progress.hidden = false; progress.value = 0;
    const r = await api.invoke('upgrade:run');
    busy = false; now.disabled = false; progress.hidden = true;
    if (r.ok) {
      title.textContent = os === 'mac' ? '安装 ClaudeBuddy' : '正在安装更新';
      message.textContent = os === 'mac' ? '拖进「应用程序」并替换，然后重新打开' : '';
      now.textContent = os === 'mac' ? '再打开安装包' : '重试';
      return;
    }
    title.textContent = '升级没成功';
    message.textContent = r.reason ?? '请检查网络后重试。';
    now.textContent = '重试';
    help.hidden = false; skip.hidden = false;
  };
  scrim.addEventListener('dispose', off, { once: true });
  document.body.append(scrim);
  return scrim;
}
