// The background guard's decisions (G-02, G-03, G-04). Pure: the daemon (main/guard-daemon.ts) probes the exit, reads
// the time zone and watches processes; this file says whether Claude may run.
import { sameZone } from './geo';

export interface GuardInput {
  lockedIp: string | null;
  /** The exit seen just now through Clash; null when it could not be read */
  exitIp: string | null;
  systemZone: string;
  lockedZone: string | null;
  tzGate: boolean;
  now: number;
}

export type Verdict = { allow: true } | { allow: false; reason: string };

/** Every 30 seconds while Claude may be running. An unreadable exit is not a reason to kill (G-03): the Claude group
 *  only holds the locked IP and REJECT, so a broken line can only mean "cannot connect" */
export function tickVerdict(i: GuardInput): Verdict {
  if (!i.lockedIp || !i.exitIp) return { allow: true };
  return i.exitIp === i.lockedIp ? { allow: true } : { allow: false, reason: `出口 IP 漂移 · ${i.exitIp}` };
}

/** When Claude starts: no exit, a wrong exit or (with the 时区检查 on) a wrong time zone keeps it closed (G-03, G-04) */
export function launchVerdict(i: GuardInput): Verdict {
  if (!i.lockedIp) return { allow: true };
  if (!i.exitIp) return { allow: false, reason: '阻止启动 · 查不到出口 IP' };
  if (i.exitIp !== i.lockedIp) return { allow: false, reason: `阻止启动 · 出口 IP 漂移 · ${i.exitIp}` };
  if (i.tzGate && i.lockedZone && !sameZone(i.systemZone, i.lockedZone, i.now)) return { allow: false, reason: '阻止启动 · 时区不对' };
  return { allow: true };
}

export interface KillRecord { at: number; reason: string }

/** Kill log kept newest first, at most this many */
export const KILL_LOG_MAX = 200;
export const addKill = (log: KillRecord[], record: KillRecord): KillRecord[] => [record, ...log].slice(0, KILL_LOG_MAX);

/** 「11-16 07:14」 for the 拦截记录 list */
export function killTime(at: number): string {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Process names that are Claude (desktop app and its helpers, Claude Code) and not ClaudeBuddy */
export function isClaudeProcess(command: string, os: 'mac' | 'win'): boolean {
  if (os === 'win') return /^claude\.exe$/i.test(command.split(/[\\/]/).pop() ?? '');
  if (/\/ClaudeBuddy\.app\//.test(command)) return false;
  if (/\/Claude\.app\/Contents\//.test(command)) return true;
  return (command.split('/').pop() ?? '') === 'claude';
}
