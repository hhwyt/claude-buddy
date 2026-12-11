// A fake window.buddy for L3 tests: answers from a table, records every call, fires events on demand.
import type { BuddyApi, Channel, CheckRowView, EventName, IpcEvents, ProtectPageView } from '../../electron/main/ipc-contract';

type Answer = (args: any) => unknown;
export interface FakeApi extends BuddyApi { calls: { channel: Channel; args: unknown }[]; fire<E extends EventName>(e: E, p: IpcEvents[E]): void; set(channel: Channel, a: Answer | unknown): void }

export const ROWS: CheckRowView[] = [
  ['direct', '直连出口', '198.51.100.17', 'info'], ['cloudflare', 'Cloudflare 出口', '203.0.113.10 · 与锁定 IP 一致', 'ok'], ['claude', 'Claude 出口', '203.0.113.10 · 与锁定 IP 一致', 'ok'],
  ['clash', 'Clash Party', '规则模式 · TUN', 'ok'], ['group', 'Claude 代理组', '已锁定住宅节点', 'ok'], ['tz', '时区', 'America/Los_Angeles', 'ok'], ['browserTz', '浏览器时区', 'America/Los_Angeles', 'ok'],
  ['ip30', '近 30 天 IP', '1 个', 'ok'], ['webrtc', 'WebRTC', '未泄露', 'ok'], ['dns', 'DNS', '未泄露', 'ok'], ['dnsMode', 'DNS 模式', 'fake-ip', 'ok'], ['clock', '时钟', '偏差 0.2 秒', 'ok'],
  ['browserLang', '浏览器语言', 'en-US', 'ok'], ['sysLang', '系统语言', '中文', 'info'], ['claudeai', 'claude.ai', '可访问 · 0.4s', 'ok'],
].map(([id, label, value, status]) => ({ id, label, value, status: status as CheckRowView['status'], tip: `${label} 的说明` }));

export const page = (over: Partial<ProtectPageView> = {}): ProtectPageView => ({
  view: { state: 'ok', word: 'LOCKED', title: '保护中', line: '', fix: null, rotating: false },
  ip: '203.0.113.10', lockedSince: Date.now() - (12 * 86400 + 3600) * 1000, latencyMs: 412, purity: 92, place: '美国 · 洛杉矶 · 住宅',
  daysLeft: 18, shopOrder: true, ip30: 1, nudge: null, checkedAt: Date.now(), rows: ROWS, ...over,
});

export function fakeApi(table: Partial<Record<Channel, Answer | unknown>> = {}): FakeApi {
  const listeners = new Map<string, Set<(p: unknown) => void>>();
  const answers: Partial<Record<Channel, Answer | unknown>> = {
    'app:state': { version: '26.11.1', os: 'mac', versionStatus: 'allowed', upgradeRequired: null, configured: true, setupPrompt: '请装上 ClaudeBuddy 的 skill：把 ~/.claudebuddy/skill 链接到…\nClaudeBuddy：https://github.com/hhwyt/claude-buddy', community: { wechatQr: null, xhsQr: null } },
    'protect:get': page(),
    'checks:run': { rows: ROWS, page: page() },
    'network:check': { ok: true },
    'update:check': { kind: 'latest' },
    'help:report': { text: 'ClaudeBuddy 26.11.1\npassword: hunter22 token=abcdef12345' },
    'aifix:prompt': { text: '请帮我修复 ClaudeBuddy 检测出的问题' },
    'settings:get': { guardRunning: true, blocked: false, lockedIp: '203.0.113.10', tzGate: true, netguard: true, autostart: true, autoRenew: false, shopOrder: true, clashRunning: true, loggedIn: true, version: '26.11.1' },
    'kills:get': [{ time: '11-16 07:14', reason: '阻止启动 · 查不到出口 IP' }],
    'restore:plan': { lines: ['后台守卫'] },
    ...table,
  };
  const api: FakeApi = {
    calls: [],
    async invoke(channel: Channel, ...args: unknown[]) {
      api.calls.push({ channel, args: args[0] });
      const a = answers[channel];
      return (typeof a === 'function' ? (a as Answer)(args[0]) : a ?? { ok: true }) as never;
    },
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(fn as (p: unknown) => void);
      return () => listeners.get(event)!.delete(fn as (p: unknown) => void);
    },
    fire(e, p) { for (const fn of listeners.get(e) ?? []) fn(p); },
    set(channel, a) { answers[channel] = a; },
  } as FakeApi;
  return api;
}

export const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));
export const $ = (id: string, root: ParentNode = document) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
export const $$ = (id: string, root: ParentNode = document) => [...root.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
export const called = (api: FakeApi, channel: Channel) => api.calls.filter(c => c.channel === channel);
