// The background guard (G-01..G-05): a process of its own, started at login (LaunchAgent / scheduled task) by this
// same program (--run-script guard-daemon.js), so it keeps working with the ClaudeBuddy window closed. Every 30 s it
// checks the exit; every 0.3 s it looks for a Claude that just started and checks that one before letting it run.
import type { Engine } from './engine';
import type { Platform } from '../platform/types';

export const TICK_MS = 30_000;
/** How often running processes are listed: a starting Claude is paused within this time (X-03) */
export const WATCH_MS = 300;
/** Helpers a Claude starts in its first seconds belong to a start already let through */
export const SAME_START_MS = 60_000;

export interface GuardLoop { stop(): void; tick(): Promise<void>; watch(): Promise<void> }

export function startGuard(engine: Engine, platform: Platform, opts: { tickMs?: number; watchMs?: number; now?: () => number; pid?: number } = {}): GuardLoop {
  const now = opts.now ?? Date.now;
  const known = new Set<number>();
  let allowedAt = 0;
  let launching: Promise<void> | null = null;
  let ticking: Promise<void> | null = null;
  engine.store.updateGuard(g => { g.pid = opts.pid ?? process.pid; });

  const tick = () => (ticking ??= engine.guardTick().catch(() => undefined).finally(() => { ticking = null; }));
  async function watch(): Promise<void> {
    if (launching) return;
    const running = await platform.claudeProcesses().catch(() => []);
    const alive = new Set(running.map(p => p.pid));
    for (const pid of [...known]) if (!alive.has(pid)) known.delete(pid);
    const fresh = running.map(p => p.pid).filter(pid => !known.has(pid));
    if (!fresh.length) return;
    fresh.forEach(pid => known.add(pid));
    if (now() - allowedAt < SAME_START_MS && !engine.store.guard().blocked && !engine.store.guard().hold) return;
    launching = engine.guardLaunch(fresh).then(ok => {
      if (ok) allowedAt = now();
      else fresh.forEach(pid => known.delete(pid));
    }).catch(() => undefined).finally(() => { launching = null; });
    await launching;
  }
  const t = setInterval(() => void tick(), opts.tickMs ?? TICK_MS);
  const w = setInterval(() => void watch(), opts.watchMs ?? WATCH_MS);
  void tick();
  return { stop() { clearInterval(t); clearInterval(w); }, tick, watch };
}

/** Another guard is already running (its pid answers) */
export function otherGuardAlive(pid: number | null, self: number): boolean {
  if (!pid || pid === self) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}
