// ALL IPC between the page and the main process. Shared by electron/ (CommonJS) and ui/ (ES modules): types and
// plain constants only. The page reaches the main process ONLY through window.buddy (electron/preload.ts).
// Secrets never cross this boundary: the page sees the locked IP, never a password, token or subscription link.

export type CheckStatus = 'ok' | 'risk' | 'bad' | 'info' | 'wait';
export type FixKind = 'clash' | 'node' | 'dns' | 'tz' | 'netguard';
export type Overall = 'ok' | 'risk' | 'off';

export interface CheckRowView { id: string; label: string; value: string; status: CheckStatus; tip: string; fix?: FixKind }

export interface ProtectStateView {
  state: Overall;
  word: 'LOCKED' | 'WARNING' | 'BLOCKED';
  title: string;
  line: string;
  fix: { kind: FixKind; label: string } | null;
  rotating: boolean;
}

export interface ProtectPageView {
  view: ProtectStateView;
  /** P-03 */
  ip: string | null;
  /** ms epoch the locked IP has been the only one since; null = 「—」 (P-04) */
  lockedSince: number | null;
  latencyMs: number | null;
  purity: number | null;
  /** 美国 · 洛杉矶 · 住宅 */
  place: string;
  daysLeft: number | null;
  /** HumansLive order (renew applies); false for an own IP */
  shopOrder: boolean;
  ip30: number;
  /** P-05: which soft banner to show, null for none */
  nudge: 'rotating' | 'datacenter' | 'autorenew' | null;
  checkedAt: number | null;
  /** The last check's 15 rows (the 工具 page) */
  rows: CheckRowView[];
}

export interface ChecksView { rows: CheckRowView[]; page: ProtectPageView }

export interface PurityRowView { label: string; value: string; status: CheckStatus; tip: string }
export interface PurityView { ok: boolean; ip: string | null; purity: number | null; word: string; rows: PurityRowView[]; reason?: string }

export interface SettingsView {
  guardRunning: boolean;
  blocked: boolean;
  lockedIp: string | null;
  tzGate: boolean;
  netguard: boolean;
  autostart: boolean;
  autoRenew: boolean | null;
  shopOrder: boolean;
  clashRunning: boolean;
  loggedIn: boolean;
  version: string;
}

export interface KillView { time: string; reason: string }

export interface AppStateView {
  version: string;
  os: 'mac' | 'win';
  versionStatus: VersionStatus;
  upgradeRequired: UpgradeRequiredView | null;
  /** S-01: false → the protect page shows 「开始」 */
  configured: boolean;
  setupPrompt: string;
  community: { wechatQr: string | null; xhsQr: string | null };
}

export interface UpgradeRequiredView { version: string; notes: string; url: string }
export type VersionStatus = 'checking' | 'offline' | 'allowed';
export interface StepView { flow: 'fix' | 'update' | 'upgrade' | 'restore' | 'check'; id: string; state: 'start' | 'done' | 'fail'; text: string }
export interface Outcome { ok: boolean; reason?: string; [extra: string]: unknown }
export type NetworkState = 'checking' | 'online' | 'offline';
export type ShopItem = 'ip' | 'kyc' | 'subs' | 'renew' | 'login' | 'order';

/** invoke channels: name → [args, result] */
export interface IpcChannels {
  'network:check': [void, Outcome];
  'app:quit': [void, void];
  'app:state': [void, AppStateView];
  'start:poll': [void, { configured: boolean }];                       // S-03
  'protect:get': [void, ProtectPageView];                              // P-01..P-05
  'checks:run': [void, ChecksView];                                    // T-02, P-01
  'purity:query': [{ ip?: string }, PurityView];                       // T-01
  'fix:run': [{ kind: FixKind }, Outcome];                             // F-01, F-02
  'aifix:prompt': [void, { text: string }];                            // T-04
  'nudge:close': [void, void];                                         // P-05
  'shop:open': [{ item: ShopItem }, void];                             // M-02, P-05
  'browser:close': [void, void];                                       // B-01
  'browser:back': [void, void];
  'browser:reload': [void, void];
  'browser:show': [void, void];
  'settings:get': [void, SettingsView];                                // E-01, E-02
  'settings:set': [{ key: 'tzGate' | 'autostart'; value: boolean }, Outcome];
  'netguard:set': [{ on: boolean }, Outcome];                          // E-01, X-01
  'kills:get': [void, KillView[]];                                     // E-01
  'clash:rewrite': [void, Outcome];                                    // E-02
  'account:logout': [void, Outcome];                                   // E-02
  'log:export': [void, Outcome & { file?: string }];                   // E-03
  'help:report': [void, { text: string }];                             // H-01
  'update:check': [void, { kind: 'new'; version: string; notes: string } | { kind: 'latest' } | { kind: 'offline' }]; // U-02
  'update:dismiss': [{ version: string }, void];
  'update:install': [void, Outcome];
  'upgrade:run': [void, Outcome];                                      // U-03
  'upgrade:skip': [void, Outcome];                                     // U-04
  'restore:plan': [void, { lines: string[] }];                         // R-01
  'restore:run': [void, Outcome];
}

/** main → page events */
export interface IpcEvents {
  network: NetworkState;
  versionStatus: VersionStatus;
  upgradeRequired: UpgradeRequiredView | null;
  update: { version: string; notes: string };
  step: StepView;
  /** width: px the right-side browser takes at the window's right edge (0 when closed) */
  browser: { open: boolean; url: string; canGoBack: boolean; width: number };
  /** The guard or a check changed what the protect page shows */
  protect: ProtectPageView;
  /** A check is running: how many rows are done (the 工具 page fills in row by row) */
  checking: { done: number; total: number };
  configured: boolean;
}

export type Channel = keyof IpcChannels;
export type EventName = keyof IpcEvents;
export type ArgsOf<C extends Channel> = IpcChannels[C][0];
export type ResultOf<C extends Channel> = IpcChannels[C][1];

export interface BuddyApi {
  invoke<C extends Channel>(channel: C, ...args: ArgsOf<C> extends void ? [] : [ArgsOf<C>]): Promise<ResultOf<C>>;
  on<E extends EventName>(event: E, fn: (payload: IpcEvents[E]) => void): () => void;
}

export const CHANNELS: Channel[] = [
  'network:check', 'app:quit', 'app:state', 'start:poll', 'protect:get', 'checks:run', 'purity:query', 'fix:run', 'aifix:prompt',
  'nudge:close', 'shop:open', 'browser:close', 'browser:back', 'browser:reload', 'browser:show', 'settings:get', 'settings:set',
  'netguard:set', 'kills:get', 'clash:rewrite', 'account:logout', 'log:export', 'help:report', 'update:check', 'update:dismiss',
  'update:install', 'upgrade:run', 'upgrade:skip', 'restore:plan', 'restore:run',
];
export const EVENTS: EventName[] = ['network', 'versionStatus', 'upgradeRequired', 'update', 'step', 'browser', 'protect', 'checking', 'configured'];
/** Reads that never wait for the opening network check (N-01) */
export const NETWORK_READ_CHANNELS: Channel[] = ['app:state', 'protect:get', 'settings:get', 'kills:get', 'help:report', 'restore:plan', 'aifix:prompt', 'start:poll'];
/** Channels a forced upgrade does not block (U-03): the gate itself and getting help */
export const VERSION_FREE_CHANNELS: Channel[] = ['network:check', 'app:state', 'app:quit', 'update:check', 'update:dismiss', 'update:install',
  'upgrade:run', 'upgrade:skip', 'browser:close', 'help:report'];
