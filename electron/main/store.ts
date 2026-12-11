// What ClaudeBuddy remembers, in ~/.claudebuddy (0700): state.json (0600) with secrets encrypted (Z-01), and the
// files the background guard keeps (guard.json, kills.json, ip-history.json). The App, claude-buddy and the guard each read
// these fresh when they need them; every write replaces the whole file atomically.
import * as path from 'node:path';
import type { KillRecord } from '../core/guard';
import type { IpSeen } from '../core/ip-history';
import type { CheckRow, Cipher, FileSystem, IpSource, RemoteConfig } from '../core/types';

export interface BuddyState {
  source: IpSource | null;
  orderNo: string | null;
  email: string | null;
  /** API token or shop password, encrypted */
  secret: string | null;
  /** The locked line; its password encrypted (Z-01) */
  proxy: { server: string; port: number; protocol: 'socks5' | 'http'; username: string; passwordSealed: string } | null;
  /** The IP Claude must use */
  lockedIp: string | null;
  lockedZone: string | null;
  lockedCountry: string | null;
  lockedCity: string | null;
  lockedType: string | null;
  expiresOn: string | null;
  orderStatus: 'active' | 'expiring' | 'expired' | null;
  autoRenew: boolean | null;
  orderUrl: string | null;
  renewUrl: string | null;
  syncedAt: number | null;
  tzGate: boolean;
  /** Set once every setup step is done and a check passed (S-03) */
  setupDoneAt: number | null;
  lastCheck: { at: number; rows: CheckRow[]; latencyMs: number | null; purity: number | null; ip30: number } | null;
  /** P-05: bound an order just now (suggest auto-renew) and whether the banner was closed */
  boughtAt: number | null;
  nudgeClosed: string | null;
  /** What ClaudeBuddy itself turned on, so 一键还原 only removes its own */
  ours: { clashAutostart: boolean; claudeCodePort: number | null; netguard: boolean };
  lastRemote: RemoteConfig | null;
  minVersionFloor: string | null;
  dismissed: { version: string; at: number } | null;
}

export const emptyState = (): BuddyState => ({
  source: null, orderNo: null, email: null, secret: null, proxy: null, lockedIp: null, lockedZone: null, lockedCountry: null,
  lockedCity: null, lockedType: null, expiresOn: null, orderStatus: null, autoRenew: null, orderUrl: null, renewUrl: null,
  syncedAt: null, tzGate: true, setupDoneAt: null, lastCheck: null, boughtAt: null, nudgeClosed: null,
  ours: { clashAutostart: false, claudeCodePort: null, netguard: false }, lastRemote: null, minVersionFloor: null, dismissed: null,
});

/** What the guard writes about itself */
export interface GuardStatus {
  /** pid of the running guard and when it last checked */
  pid: number | null;
  tickAt: number | null;
  exitIp: string | null;
  /** Why Claude is kept closed; null when it may run */
  blocked: string | null;
  /** A Clash change is in progress (F-02): every Claude start is closed until it is released */
  hold: { reason: string; at: number } | null;
}

export const emptyGuard = (): GuardStatus => ({ pid: null, tickAt: null, exitIp: null, blocked: null, hold: null });

export function createStore(fs: FileSystem, dir: string, cipher: Cipher) {
  const file = (name: string) => path.join(dir, name);
  const readJson = <T>(name: string, fallback: () => T): T => {
    try { const t = fs.readText(file(name)); return t ? { ...fallback(), ...JSON.parse(t) } : fallback(); } catch { return fallback(); }
  };
  const readList = <T>(name: string): T[] => { try { const v = JSON.parse(fs.readText(file(name)) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
  const write = (name: string, value: unknown) => fs.writeText(file(name), `${JSON.stringify(value, null, 2)}\n`);
  return {
    dir,
    load: (): BuddyState => {
      const s = readJson('state.json', emptyState);
      return { ...s, ours: { ...emptyState().ours, ...(s.ours ?? {}) } };
    },
    save: (s: BuddyState) => write('state.json', s),
    update(fn: (s: BuddyState) => void): BuddyState { const s = this.load(); fn(s); this.save(s); return s; },
    seal: (text: string) => Buffer.from(cipher.encrypt(text)).toString('base64'),
    open: (sealed: string | null): string | null => {
      if (!sealed) return null;
      try { return cipher.decrypt(new Uint8Array(Buffer.from(sealed, 'base64'))); } catch { return null; }
    },
    guard: (): GuardStatus => readJson('guard.json', emptyGuard),
    saveGuard: (g: GuardStatus) => write('guard.json', g),
    updateGuard(fn: (g: GuardStatus) => void): GuardStatus { const g = this.guard(); fn(g); this.saveGuard(g); return g; },
    kills: () => readList<KillRecord>('kills.json'),
    saveKills: (k: KillRecord[]) => write('kills.json', k),
    history: () => readList<IpSeen>('ip-history.json'),
    saveHistory: (h: IpSeen[]) => write('ip-history.json', h),
    logFile: file('claudebuddy.log'),
  };
}

export type Store = ReturnType<typeof createStore>;
