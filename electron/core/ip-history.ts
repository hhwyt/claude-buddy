// Every exit IP seen in the last 30 days (G-06), for 「30 天换了 N 个 IP」 (P-04, W-02) and 已锁定时长 (P-03).

export interface IpSeen { ip: string; first: number; last: number }

export const WINDOW_MS = 30 * 86_400_000;

/** History with this sighting merged in and entries older than 30 days dropped */
export function recordIp(history: IpSeen[], ip: string, now: number): IpSeen[] {
  const kept = history.filter(h => now - h.last <= WINDOW_MS);
  const seen = kept.find(h => h.ip === ip);
  if (seen) seen.last = now;
  else kept.push({ ip, first: now, last: now });
  return kept;
}

/** Distinct IPs within 30 days */
export const distinctIps = (history: IpSeen[], now: number): number => history.filter(h => now - h.last <= WINDOW_MS).length;

/** Since when this IP has been the only one (no other IP seen after it came); null when it was never seen */
export function lockedSince(history: IpSeen[], ip: string | null): number | null {
  const mine = history.find(h => h.ip === ip);
  if (!mine) return null;
  const othersLast = history.filter(h => h.ip !== ip).reduce((m, h) => Math.max(m, h.last), 0);
  return Math.max(mine.first, othersLast);
}

/** T-03: 1 IP passes, 2–6 is a risk, 7 or more is bad; 0 (nothing seen yet) is still waiting */
export function ipCountStatus(count: number): 'ok' | 'risk' | 'bad' | 'wait' {
  return count === 0 ? 'wait' : count === 1 ? 'ok' : count < 7 ? 'risk' : 'bad';
}

/** 「12d 04:31:08」 (P-03, monospace) */
export function formatUptime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(s / 86400)}d ${pad(Math.floor((s % 86400) / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}
