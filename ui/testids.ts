// data-testid values shared by the pages and the L3 / L4 tests.
export const TID = {
  shell: { side: 'side', main: 'main', browser: 'browser-btn', navProtect: 'nav-protect', navTools: 'nav-tools', navLearn: 'nav-learn', navShop: 'nav-shop', navCommunity: 'nav-community', navSettings: 'nav-settings', navDot: 'nav-dot', version: 'side-version' },
  start: { root: 'start', prompt: 'start-prompt', copy: 'start-copy', wait: 'start-wait' },
  protect: { root: 'protect', radar: 'radar', word: 'state-word', line: 'state-line', fix: 'protect-fix', aiFix: 'protect-aifix', renew: 'protect-renew', metrics: 'metrics', ip: 'metric-ip', locked: 'metric-locked', latency: 'metric-latency', purity: 'metric-purity', days: 'days-left', renewLink: 'renew-link', nudge: 'nudge', nudgeGo: 'nudge-go', nudgeClose: 'nudge-close' },
  tools: { root: 'tools', tabEnv: 'tab-env', tabPure: 'tab-pure', head: 'tools-head', run: 'tools-run', aiFix: 'tools-aifix', row: 'check-row', fix: 'row-fix', ipInput: 'ip-input', query: 'ip-query', mine: 'ip-mine', gauge: 'gauge' },
  aiFix: { text: 'aifix-text' },
  learn: { root: 'learn', row: 'learn-row', buyIp: 'learn-buyip', subs: 'learn-subs', tools: 'learn-tools', ipState: 'learn-ipstate' },
  shop: { root: 'shop', ip: 'shop-ip', kyc: 'shop-kyc', subs: 'shop-subs' },
  community: { root: 'community', qr: 'community-qr', xhsQr: 'community-xhs', copied: 'community-copied' },
  settings: { root: 'settings', guardState: 'set-guard', lockedIp: 'set-locked', tzGate: 'set-tz', netguard: 'set-netguard', kills: 'set-kills', autostart: 'set-autostart', skill: 'set-skill', autoRenew: 'set-autorenew', rewrite: 'set-rewrite', account: 'set-account', update: 'set-update', log: 'set-log', restore: 'set-restore' },
  dialog: { root: 'dialog', confirm: 'dialog-confirm', cancel: 'dialog-cancel' },
  toast: 'toast',
  help: 'help-link',
  update: { badge: 'update-badge', root: 'update-dialog', later: 'update-later', now: 'update-now', progress: 'update-progress' },
  upgrade: { root: 'upgrade', download: 'upgrade-now', skip: 'upgrade-skip', progress: 'upgrade-progress' },
  network: { root: 'network', retry: 'network-retry' },
  browser: { panel: 'browser-panel', back: 'browser-back', reload: 'browser-reload', address: 'browser-address', close: 'browser-close' },
} as const;
