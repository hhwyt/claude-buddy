// Exit addresses (T-02, T-03, G-02): what Cloudflare sees for claude.ai (claude.ai/cdn-cgi/trace), what the Claude
// route sees (api.ipify.org, routed into the Claude group by our rules: the backup check) and the direct exit (only
// shown for comparison). Pure parsing; main/http.ts makes the requests.
import { isIpv4 } from './residential';

export const TRACE_URL = 'https://claude.ai/cdn-cgi/trace';
export const IPIFY_URL = 'https://api.ipify.org';
/** A Chinese echo service: user rules send it DIRECT, so it shows the real exit */
export const DIRECT_URL = 'https://4.ipw.cn';

export interface Trace { ip: string; loc: string | null; ts: number | null }

/** Cloudflare's trace (key=value lines) → ip, loc, server time (seconds) */
export function parseTrace(text: string | null): Trace | null {
  if (!text) return null;
  const field = (name: string) => (new RegExp(`^${name}=(.*)$`, 'm').exec(text) ?? [])[1]?.trim() ?? null;
  const ip = field('ip');
  if (!ip || !isIpv4(ip)) return null;
  const ts = Number(field('ts'));
  return { ip, loc: field('loc'), ts: Number.isFinite(ts) && ts > 0 ? ts : null };
}

/** A plain-text IP echo (ipify, ipw.cn) → the IPv4 address or null */
export function parseEcho(text: string | null): string | null {
  const ip = (text ?? '').trim();
  return isIpv4(ip) ? ip : null;
}

/** The exit the guard trusts: Cloudflare's trace first, ipify when the trace did not answer (G-02) */
export const guardExit = (trace: Trace | null, ipify: string | null): string | null => trace?.ip ?? ipify;

/** Seconds the local clock is off from Cloudflare's (positive = local is ahead); null when unknown */
export function clockSkew(trace: Trace | null, localMs: number, roundTripMs: number): number | null {
  if (!trace?.ts) return null;
  return Math.round((localMs - roundTripMs / 2 - trace.ts * 1000) / 100) / 10;
}
