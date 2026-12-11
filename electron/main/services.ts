// Every IPC handler, built from the engine, the update logic and the right-side browser. Electron-free so it runs
// under vitest; app.ts passes the real pieces in.
import * as path from 'node:path';
import { hide } from '../core/redact';
import { setupPrompt } from '../core/prompts';
import { shopLink } from '../core/remote';
import type { FileSystem } from '../core/types';
import type { Engine } from './engine';
import type { Handlers } from './ipc';
import type { ChecksView, EventName, IpcEvents, ShopItem } from './ipc-contract';
import type { RightBrowser } from './browser';
import type { Updates } from './updates';

export const START_POLL_MS = 3000;

export interface ServiceDeps {
  engine: Engine;
  updates: Updates;
  browser: RightBrowser;
  fs: FileSystem;
  version: string;
  os: 'mac' | 'win';
  emit<E extends EventName>(event: E, payload: IpcEvents[E]): void;
  notify(title: string, body: string): void;
  /** ClaudeBuddy at login (E-02) */
  loginItem: { get(): boolean; set(on: boolean): void };
  /** The right-side browser has a HumansLive session (E-02 账号) */
  loggedIn(): Promise<boolean>;
  clearBrowserData(): Promise<void>;
  downloadsDir: string;
  /** Data URLs of the community codes from the signed config (C-01), null when not fetched */
  communityQr(): Promise<{ wechatQr: string | null; xhsQr: string | null }>;
  now(): number;
}

export function createServices(d: ServiceDeps) {
  const { engine, updates } = d;
  const store = engine.store;
  let configuredSent = false;
  let checking: Promise<ChecksView> | null = null;

  const runCheck = () => (checking ??= engine.check((done, total) => d.emit('checking', { done, total }))
    .then(r => { d.emit('protect', r.page); return { rows: r.rows, page: r.page }; })
    .finally(() => { checking = null; }));

  const shopUrl = (item: ShopItem): string | null => {
    const links = updates.remote().shop;
    const s = store.load();
    const url = item === 'renew' ? s.renewUrl ?? links.renew : item === 'order' ? s.orderUrl ?? links.renew : links[item];
    return url ? shopLink(url, d.version) : null;
  };

  const report = () => {
    const s = store.load();
    const rows = s.lastCheck?.rows ?? [];
    const logText = (d.fs.readText(store.logFile) ?? '').split('\n').slice(-120).join('\n');
    return hide([
      `ClaudeBuddy ${d.version} · ${d.os === 'mac' ? 'macOS' : 'Windows'}`,
      `锁定 IP：${s.lockedIp ?? '没有'}`,
      '', '检测结果', ...(rows.length ? rows.map(r => `${r.label}：${r.value}（${r.status}）`) : ['还没测']),
      '', '拦截记录', ...engine.kills().slice(0, 20).map(k => `${k.time} ${k.reason}`),
      '', '日志（密钥已打码）', logText,
    ].join('\n'));
  };

  const handlers: Handlers = {
    'app:state': async () => {
      const s = store.load();
      return {
        version: d.version, os: d.os, versionStatus: updates.versionStatus(), upgradeRequired: updates.upgradeRequired(),
        configured: !!s.setupDoneAt, setupPrompt: setupPrompt(updates.remote().prompts.setup, d.os), community: await d.communityQr(),
      };
    },
    // S-03: the 开始 page asks every 3 s; once the AI has finished setup, check, and come in when it passes
    'start:poll': async () => {
      const st = await engine.status();
      if (!st.configured) return { configured: false };
      const r = await runCheck();
      const passed = r.rows.every(x => x.status !== 'bad');
      if (passed && !configuredSent) {
        configuredSent = true;
        d.notify('已配好', `Claude 只走 ${store.load().lockedIp}`);
        d.emit('configured', true);
      }
      return { configured: passed };
    },
    'protect:get': () => engine.protectPage(),
    'checks:run': () => runCheck(),
    'purity:query': ({ ip }) => engine.purity(ip),
    'fix:run': async ({ kind }) => {
      d.emit('step', { flow: 'fix', id: kind, state: 'start', text: '' });
      const r = await engine.fix(kind);
      d.emit('step', { flow: 'fix', id: kind, state: r.ok ? 'done' : 'fail', text: r.reason ?? '' });
      if (r.ok) { void runCheck(); if (kind !== 'clash') d.notify('已恢复', r.lines.at(-1) ?? ''); }
      return { ok: r.ok, reason: r.reason ? `修复没成功：${r.reason}` : undefined };
    },
    'aifix:prompt': () => ({ text: engine.aiPrompt() }),
    'nudge:close': () => { engine.nudgeClose(); },
    'shop:open': async ({ item }) => { const url = shopUrl(item); if (url) await d.browser.open(url); },
    'browser:show': () => d.browser.showLast(),
    'browser:close': () => d.browser.close(),
    'browser:back': () => d.browser.back(),
    'browser:reload': () => d.browser.reload(),
    'settings:get': async () => {
      const s = store.load();
      const g = store.guard();
      return {
        guardRunning: !!g.tickAt && d.now() - g.tickAt < 120_000, blocked: !!g.blocked, lockedIp: s.lockedIp, tzGate: s.tzGate,
        netguard: await engine.netguardOn(), autostart: d.loginItem.get(), autoRenew: s.autoRenew,
        shopOrder: !!s.source && s.source !== 'own', clashRunning: await engine.clashRunning(),
        loggedIn: await d.loggedIn(), version: d.version,
      };
    },
    'settings:set': ({ key, value }) => {
      if (key === 'tzGate') engine.setTzGate(value);
      else d.loginItem.set(value);
      return { ok: true };
    },
    'netguard:set': async ({ on }) => {
      const r = on ? await engine.fix('netguard') : await engine.netguardOff();
      return { ok: r.ok, reason: r.reason };
    },
    'kills:get': () => engine.kills(),
    'clash:rewrite': async () => {
      const r = await engine.applyRules();
      if (r.ok) { d.notify('已恢复', r.lines.at(-1) ?? ''); void runCheck(); }
      return { ok: r.ok, reason: r.reason ? `重写没成功：${r.reason}` : undefined };
    },
    'account:logout': async () => { await d.clearBrowserData(); return { ok: true }; },
    'log:export': () => {
      const day = new Date(d.now()).toISOString().slice(0, 10);
      const file = path.join(d.downloadsDir, `ClaudeBuddy-日志-${day}.txt`);
      d.fs.writeText(file, report(), 0o644);
      return { ok: true, file };
    },
    'help:report': () => ({ text: report() }),
    'update:check': () => updates.check(),
    'update:dismiss': ({ version }) => updates.dismiss(version),
    'update:install': () => updates.install(),
    'upgrade:run': () => updates.upgrade(),
    'upgrade:skip': () => updates.skip(),
    'restore:plan': async () => ({ lines: await engine.restorePlan() }),
    'restore:run': async () => {
      const r = await engine.restore();
      configuredSent = false;
      return { ok: r.ok, lines: r.lines };
    },
  };
  return { handlers, runCheck, report };
}
