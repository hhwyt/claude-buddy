// IP purity (T-01, G-05) from humanslive.ai/api/ip-check: type, native or broadcast, ASN, proxy flags, risk score.
// Purity on screen = 100 − risk score (higher is cleaner). Pure parsing; the request is in main.

export const IP_CHECK_URL = 'https://humanslive.ai/api/ip-check';
/** A risk score above this, or a datacenter IP, is not clean enough for Claude */
export const MAX_RISK_SCORE = 40;

export interface Purity {
  ip: string;
  type: 'residential' | 'business' | 'datacenter' | 'mobile' | 'unknown';
  broadcast: boolean | null;
  asn: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  flagged: boolean;
  score: number | null;
  /** 0..100, null when the score is unknown */
  purity: number | null;
  clean: boolean;
}

interface Answer {
  ip?: string; type?: string; broadcast?: boolean; score?: number | null; flags?: unknown[];
  asn?: { number?: number; name?: string };
  locations?: { source?: string; country?: string; region?: string; city?: string }[];
}

const TYPES = ['residential', 'business', 'datacenter', 'mobile'] as const;

export function parsePurity(text: string | null): Purity | null {
  let a: Answer;
  try { a = JSON.parse(text ?? ''); } catch { return null; }
  if (!a || typeof a !== 'object' || typeof a.ip !== 'string') return null;
  const type = (TYPES as readonly string[]).includes(a.type ?? '') ? a.type as Purity['type'] : 'unknown';
  const score = typeof a.score === 'number' ? a.score : null;
  // The location most sources agree on, with a region (state) when one has it
  const located = (a.locations ?? []).filter(l => l.country);
  const best = located.find(l => l.region && l.city) ?? located.find(l => l.region) ?? located[0];
  return {
    ip: a.ip, type,
    broadcast: typeof a.broadcast === 'boolean' ? a.broadcast : null,
    asn: a.asn?.number ? `AS${a.asn.number}${a.asn.name ? ` · ${a.asn.name.replace(/^[A-Z0-9-]+ - /, '')}` : ''}` : null,
    country: best?.country ?? null, region: best?.region || null, city: best?.city || null,
    flagged: Array.isArray(a.flags) && a.flags.length > 0,
    score,
    purity: score === null ? null : Math.max(0, Math.min(100, 100 - score)),
    clean: type !== 'datacenter' && score !== null && score <= MAX_RISK_SCORE,
  };
}

/** Word under the purity ring */
export function purityWord(purity: number | null): string {
  if (purity === null) return '';
  return purity >= 90 ? '极度纯净' : purity >= 70 ? '纯净' : purity >= 50 ? '一般' : '不纯净';
}
