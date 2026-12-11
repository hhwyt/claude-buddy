import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { isSafeUrl, loadRemote, shopLink, validateRemote, verifySignature, REMOTE_CONFIG_URLS } from '../../../electron/core/remote';
import { REMOTE_CONFIG_PUBLIC_KEY } from '../../../electron/core/remote-key';
import { TEST_PUBLIC_KEY, testSign } from '../../fakes/remote-test-key.mjs';

const root = path.join(__dirname, '..', '..', '..');
const bundledText = fs.readFileSync(path.join(root, 'remote', 'config.json'), 'utf8');
const bundled = validateRemote(bundledText)!;
const clone = () => JSON.parse(bundledText);

describe('remote config', () => {
  it('U-01 the bundled config is valid and signed with the release key', () => {
    expect(bundled.latest.version).toMatch(/^\d{2}\.\d{1,2}\.\d+$/);
    const sig = fs.readFileSync(path.join(root, 'remote', 'config.json.sig'), 'utf8');
    expect(verifySignature(bundledText, sig, REMOTE_CONFIG_PUBLIC_KEY)).toBe(true);
    expect(REMOTE_CONFIG_URLS.every(u => u.startsWith('https://'))).toBe(true);
  });

  it('U-01 rejects broken shapes', () => {
    expect(validateRemote('{')).toBeNull();
    expect(validateRemote('[]')).toBeNull();
    for (const mutate of [
      (c: any) => { c.schema = 2; },
      (c: any) => { c.minVersion = 'x'; },
      (c: any) => { c.latest = null; },
      (c: any) => { c.latest.version = 'v1'; },
      (c: any) => { c.latest.macSha256 = 'nothex'; },
      (c: any) => { c.community = null; },
      (c: any) => { c.community.wechatQrUrl = 'http://evil.example/qr.png'; },
      (c: any) => { c.shop = null; },
      (c: any) => { c.shop.ip = 'https://evil.example/ip'; },
      (c: any) => { c.shop.kyc = ''; },
      (c: any) => { c.prompts = {}; },
      (c: any) => { c.prompts.setup = 'no placeholder'; },
    ]) {
      const c = clone(); mutate(c);
      expect(validateRemote(JSON.stringify(c))).toBeNull();
    }
    const c = clone(); delete c.minVersion; c.latest.macSha256 = 'a'.repeat(64); c.latest.winSha256 = 'b'.repeat(64);
    expect(validateRemote(JSON.stringify(c))).toMatchObject({ minVersion: '0.0.0', latest: { macSha256: 'a'.repeat(64), winSha256: 'b'.repeat(64) } });
  });

  it('U-01 only https URLs on known hosts', () => {
    expect(isSafeUrl('')).toBe(true);
    expect(isSafeUrl('https://github.com/x')).toBe(true);
    expect(isSafeUrl('http://github.com/x')).toBe(false);
    expect(isSafeUrl('not a url')).toBe(false);
    expect(isSafeUrl('https://shop.humanslive.ai/x', ['shop.humanslive.ai'])).toBe(true);
  });

  it('U-01 version comes from the first correctly signed copy; cache, then bundled, otherwise', async () => {
    const other = clone(); other.latest.version = '26.12.1';
    const text = JSON.stringify(other);
    const answers: Record<string, string> = { 'a': 'x', 'a.sig': testSign('y'), 'b': text, 'b.sig': testSign(text) };
    const fetch = async (u: string) => { if (!(u in answers)) throw new Error('down'); return answers[u]; };
    expect(await loadRemote(['a', 'b'], fetch, null, bundled, TEST_PUBLIC_KEY)).toMatchObject({ source: 'online', config: { latest: { version: '26.12.1' } } });
    expect(await loadRemote(['z'], fetch, other as any, bundled, TEST_PUBLIC_KEY)).toMatchObject({ source: 'cache' });
    expect(await loadRemote(['z'], fetch, null, bundled, TEST_PUBLIC_KEY)).toMatchObject({ source: 'bundled' });
    expect(verifySignature('x', 'not base64!!', TEST_PUBLIC_KEY)).toBe(false);
    expect(verifySignature('x', testSign('x'), 'bad key')).toBe(false);
  });

  it('M-02 shop links carry utm_source=claudebuddy and the version', () => {
    const u = new URL(shopLink(bundled.shop.ip, '26.11.1'));
    expect(u.hostname).toBe('shop.humanslive.ai');
    expect(u.searchParams.get('utm_source')).toBe('claudebuddy');
    expect(u.searchParams.get('v')).toBe('26.11.1');
    expect(new URL(shopLink('https://shop.humanslive.ai/x?a=1', '1')).searchParams.get('a')).toBe('1');
  });
});
