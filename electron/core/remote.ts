// Signed remote config (U-01, S-02, M-02, C-01): version, shop links, community codes and the 「开始」 prompt can change
// without a release. Anti-forgery: every fetched copy must come with config.json.sig (base64 Ed25519 over the exact
// bytes, made by scripts/sign-remote-config.mjs) from the same source; a missing or wrong signature counts as
// unreachable. The bundled copy is trusted as is (it ships inside the integrity-checked app.asar).
import { createPublicKey, verify } from 'node:crypto';
import type { RemoteConfig } from './types';

export type Fetcher = (url: string, timeoutMs: number) => Promise<string>;

export const REMOTE_TIMEOUT_MS = 8000;

export const REMOTE_CONFIG_URLS = [
  'https://hhwyt.xyz/claude-buddy-releases/remote/config.json',
  'https://hhwyt.github.io/claude-buddy-releases/remote/config.json',
  'https://cdn.jsdelivr.net/gh/hhwyt/claude-buddy-releases@main/remote/config.json',
  'https://raw.githubusercontent.com/hhwyt/claude-buddy-releases/main/remote/config.json',
];

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown): x is string => typeof x === 'string';
const VERSION = /^\d+(\.\d+){0,3}$/;

/** Hosts an installer or community-code URL may point at */
export const DOWNLOAD_HOSTS = ['github.com', 'objects.githubusercontent.com', 'raw.githubusercontent.com', 'cdn.jsdelivr.net'];
/** Hosts a shop link may point at (M-02) */
export const SHOP_HOSTS = ['shop.humanslive.ai'];

/** '' (not set) or an https URL on one of these hosts */
export function isSafeUrl(url: string, hosts: string[] = DOWNLOAD_HOSTS): boolean {
  if (url === '') return true;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && hosts.includes(u.hostname);
  } catch {
    return false;
  }
}

/** Parsed config, or null when anything required is missing or the wrong shape (a broken file is never used) */
export function validateRemote(text: string): RemoteConfig | null {
  let d: unknown;
  try { d = JSON.parse(text); } catch { return null; }
  if (!isObj(d) || d.schema !== 1) return null;
  const { latest, community, shop, prompts, minVersion = '0.0.0' } = d;
  if (!str(minVersion) || !VERSION.test(minVersion)) return null;
  if (!isObj(latest) || ![latest.version, latest.notes, latest.macUrl, latest.winUrl].every(str)) return null;
  if (!VERSION.test(latest.version as string)) return null;
  for (const digest of [latest.macSha256, latest.winSha256]) {
    if (digest !== undefined && (typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest))) return null;
  }
  if (!isObj(community) || !str(community.wechatQrUrl) || !str(community.xhsQrUrl)) return null;
  if (![latest.macUrl, latest.winUrl, community.wechatQrUrl, community.xhsQrUrl].every(u => isSafeUrl(u as string))) return null;
  if (!isObj(shop)) return null;
  const links = [shop.ip, shop.kyc, shop.subs, shop.renew, shop.login];
  if (!links.every(u => str(u) && u !== '' && isSafeUrl(u, SHOP_HOSTS))) return null;
  if (!isObj(prompts) || !str(prompts.setup) || !prompts.setup.includes('{skillDir}')) return null;
  return {
    schema: 1,
    latest: {
      version: latest.version as string, notes: latest.notes as string, macUrl: latest.macUrl as string, winUrl: latest.winUrl as string,
      ...(latest.macSha256 ? { macSha256: latest.macSha256 as string } : {}), ...(latest.winSha256 ? { winSha256: latest.winSha256 as string } : {}),
    },
    minVersion,
    community: { wechatQrUrl: community.wechatQrUrl, xhsQrUrl: community.xhsQrUrl },
    shop: { ip: shop.ip as string, kyc: shop.kyc as string, subs: shop.subs as string, renew: shop.renew as string, login: shop.login as string },
    prompts: { setup: prompts.setup },
  };
}

/** Whether sigBase64 is publicKeyPem's Ed25519 signature over text's UTF-8 bytes; never throws */
export function verifySignature(text: string, sigBase64: string, publicKeyPem: string): boolean {
  try {
    const sig = Buffer.from(sigBase64.trim(), 'base64');
    return sig.length === 64 && verify(null, Buffer.from(text, 'utf8'), createPublicKey(publicKeyPem), sig);
  } catch {
    return false;
  }
}

export type RemoteSource = 'online' | 'cache' | 'bundled';

/** The first valid, correctly signed answer wins; the signature is <url>.sig on the same source */
export async function loadRemote(urls: string[], fetch: Fetcher, lastGood: RemoteConfig | null, bundled: RemoteConfig,
  publicKeyPem: string): Promise<{ config: RemoteConfig; source: RemoteSource }> {
  for (const url of urls) {
    try {
      const [text, sig] = await Promise.all([fetch(url, REMOTE_TIMEOUT_MS), fetch(`${url}.sig`, REMOTE_TIMEOUT_MS)]);
      const config = verifySignature(text, sig, publicKeyPem) ? validateRemote(text) : null;
      if (config) return { config, source: 'online' };
    } catch { /* next one */ }
  }
  return lastGood ? { config: lastGood, source: 'cache' } : { config: bundled, source: 'bundled' };
}

/** M-02: a shop link from the signed config with where the visit came from (utm_source=claudebuddy) and the version */
export function shopLink(url: string, version: string): string {
  const u = new URL(url);
  u.searchParams.set('utm_source', 'claudebuddy');
  u.searchParams.set('v', version);
  return u.toString();
}
