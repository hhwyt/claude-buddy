import { describe, expect, it } from 'vitest';
import { clockSkew, guardExit, parseEcho, parseTrace } from '../../../electron/core/egress';
import { parsePurity, purityWord } from '../../../electron/core/purity';
import { distinctIps, formatUptime, ipCountStatus, lockedSince, recordIp, WINDOW_MS } from '../../../electron/core/ip-history';
import { cityName, offsetMinutes, sameZone, zoneFor, zoneName, WINDOWS_ZONES } from '../../../electron/core/geo';
import { hide, maskSecret } from '../../../electron/core/redact';
import { displayWidth, table, STATUS_MARK } from '../../../electron/core/table';
import { hasProxy, proxyUrl, withoutProxy, withProxy } from '../../../electron/core/claude-code';
import { restorePlan } from '../../../electron/core/restore';

describe('egress', () => {
  it('G-02 the trace is the source, ipify the backup', () => {
    expect(parseTrace('fl=1\nip=203.0.113.10\nts=1795762200.000\nloc=US\n')).toEqual({ ip: '203.0.113.10', loc: 'US', ts: 1795762200 });
    expect(parseTrace('ip=::1\n')).toBeNull();
    expect(parseTrace('loc=US')).toBeNull();
    expect(parseTrace(null)).toBeNull();
    expect(parseTrace('ip=1.2.3.4\nts=x')).toEqual({ ip: '1.2.3.4', loc: null, ts: null });
    expect(parseEcho(' 1.2.3.4\n')).toBe('1.2.3.4');
    expect(parseEcho('<html>')).toBeNull();
    expect(parseEcho(null)).toBeNull();
    expect(guardExit({ ip: 'a', loc: null, ts: null }, 'b')).toBe('a');
    expect(guardExit(null, 'b')).toBe('b');
    expect(clockSkew({ ip: 'a', loc: null, ts: 1000 }, 1_000_700, 400)).toBe(0.5);
    expect(clockSkew(null, 1, 1)).toBeNull();
  });
});

describe('purity', () => {
  it('T-01 purity from the ip-check answer', () => {
    const p = parsePurity(JSON.stringify({ ip: '1.2.3.4', type: 'residential', broadcast: false, score: 8, flags: [], asn: { number: 2914, name: 'NTT-LTD-2914 - NTT America, Inc.' },
      locations: [{ source: 'MaxMind', country: 'US', region: '', city: '' }, { source: 'DB-IP', country: 'US', region: 'California', city: 'Los Angeles' }] }))!;
    expect(p).toMatchObject({ type: 'residential', broadcast: false, asn: 'AS2914 · NTT America, Inc.', region: 'California', city: 'Los Angeles', purity: 92, clean: true, flagged: false });
    const dc = parsePurity(JSON.stringify({ ip: '1.2.3.4', type: 'datacenter', score: 20, flags: ['proxy'], locations: [{ country: 'US' }] }))!;
    expect(dc).toMatchObject({ clean: false, flagged: true, region: null, asn: null });
    expect(parsePurity(JSON.stringify({ ip: '1.2.3.4', type: 'weird', score: null }))).toMatchObject({ type: 'unknown', purity: null, clean: false, country: null });
    expect(parsePurity('nope')).toBeNull();
    expect(parsePurity('{"x":1}')).toBeNull();
    expect(parsePurity(JSON.stringify({ ip: '1', asn: { number: 1 } }))!.asn).toBe('AS1');
    expect([purityWord(95), purityWord(75), purityWord(55), purityWord(10), purityWord(null)]).toEqual(['极度纯净', '纯净', '一般', '不纯净', '']);
  });
});

describe('ip history', () => {
  it('G-06 every exit IP of the last 30 days is kept', () => {
    let h = recordIp([], 'a', 1000);
    h = recordIp(h, 'a', 2000);
    h = recordIp(h, 'b', 3000);
    expect(h).toEqual([{ ip: 'a', first: 1000, last: 2000 }, { ip: 'b', first: 3000, last: 3000 }]);
    expect(distinctIps(h, 3000)).toBe(2);
    expect(distinctIps(h, 2000 + WINDOW_MS + 1)).toBe(1);
    expect(recordIp(h, 'c', 3001 + WINDOW_MS).map(x => x.ip)).toEqual(['c']);
    expect(lockedSince(h, 'b')).toBe(3000);
    expect(lockedSince(recordIp(h, 'a', 4000), 'a')).toBe(3000);
    expect(lockedSince(h, 'z')).toBeNull();
    expect(ipCountStatus(3)).toBe('risk');
  });
  it('P-03 locked time in monospace d hh:mm:ss', () => {
    expect(formatUptime(((12 * 24 + 4) * 3600 + 31 * 60 + 8) * 1000)).toBe('12d 04:31:08');
    expect(formatUptime(-5)).toBe('0d 00:00:00');
  });
});

describe('geo', () => {
  it('G-04 the locked IP location decides the time zone; zones compare by offset', () => {
    expect(zoneFor('US', 'California')).toBe('America/Los_Angeles');
    expect(zoneFor('US', 'Nowhere')).toBe('America/Los_Angeles');
    expect(zoneFor('JP', null)).toBe('Asia/Tokyo');
    expect(zoneFor('ZZ', null)).toBeNull();
    expect(zoneFor(null, null)).toBeNull();
    const at = Date.UTC(2026, 10, 26);
    expect(offsetMinutes('America/Los_Angeles', at)).toBe(-480);
    expect(offsetMinutes('Not/AZone', at)).toBeNull();
    expect(sameZone('America/Vancouver', 'America/Los_Angeles', at)).toBe(true);
    expect(sameZone('Asia/Shanghai', 'America/Los_Angeles', at)).toBe(false);
    expect(sameZone(null, 'America/Los_Angeles', at)).toBe(false);
    expect(sameZone('Not/AZone', 'Not/AZone', at)).toBe(false);
    expect(zoneName('America/Los_Angeles')).toBe('洛杉矶');
    expect(zoneName('Europe/Paris')).toBe('Europe/Paris');
    expect(cityName('Los Angeles')).toBe('洛杉矶');
    expect(cityName('Fresno')).toBe('Fresno');
    expect(cityName(null)).toBeNull();
    expect(WINDOWS_ZONES['America/Los_Angeles']).toBe('Pacific Standard Time');
  });
});

describe('redaction', () => {
  it('H-01 passwords, tokens and subscription links are masked', () => {
    const text = [
      'Authorization: Bearer tok_abcdef123456', 'password: "p@ss w"', '{"token":"abc123def"}', 'API 令牌：tok_9876543',
      '203.0.113.10:50101:hl_user:pw-secret', 'https://sub.example.com/link?token=SECRET123', 'Guest YWJjZGVmZw',
    ].join('\n');
    const out = hide(text);
    for (const secret of ['tok_abcdef123456', 'p@ss', 'abc123def', 'tok_9876543', 'pw-secret', 'SECRET123', 'YWJjZGVmZw']) expect(out).not.toContain(secret);
    expect(out).toContain('203.0.113.10:50101:hl_user:****');
    expect(maskSecret('abcdef')).toBe('ab***');
    expect(maskSecret(null)).toBe('');
  });
});

describe('cli table', () => {
  it('L-01 a table with the conclusion on the last line', () => {
    const out = table([['住宅 IP', '1.2.3.4'], ['Clash', 'ok']], '已配好');
    expect(out.split('\n')).toEqual(['住宅 IP  1.2.3.4', 'Clash    ok', '', '结论：已配好']);
    expect(STATUS_MARK.ok).toBe('✓');
    expect(displayWidth('Clash Party')).toBe(11);
    expect(displayWidth('住宅链路')).toBe(8);
  });
});

describe('claude code settings', () => {
  it('X-01 Claude Code goes through the proxy port; the user fields are kept and only ours are removed', () => {
    const merged = withProxy('{"model":"opus","env":{"FOO":"1"}}', 7890)!;
    expect(JSON.parse(merged)).toEqual({ model: 'opus', env: { FOO: '1', HTTPS_PROXY: proxyUrl(7890), HTTP_PROXY: proxyUrl(7890) } });
    expect(hasProxy(merged, 7890)).toBe(true);
    expect(hasProxy(merged, 7891)).toBe(false);
    expect(withProxy('not json', 7890)).toBeNull();
    expect(withProxy('[1]', 7890)).toBeNull();
    expect(JSON.parse(withProxy(null, 1)!).env.HTTPS_PROXY).toBe(proxyUrl(1));
    expect(JSON.parse(withProxy('{"env":[1]}', 1)!).env.HTTP_PROXY).toBe(proxyUrl(1));
    expect(JSON.parse(withoutProxy(merged, 7890)!)).toEqual({ model: 'opus', env: { FOO: '1' } });
    expect(JSON.parse(withoutProxy(withProxy('{}', 1), 1)!)).toEqual({});
    expect(withoutProxy(merged, 1)).toBeNull();
    expect(withoutProxy('{"a":1}', 1)).toBeNull();
    expect(withoutProxy('bad', 1)).toBeNull();
    expect(hasProxy(null, 1)).toBe(false);
  });
});

describe('restore plan', () => {
  it('R-01 lists only what ClaudeBuddy added', () => {
    expect(restorePlan({ override: true, guard: true, netguard: true, skillLinks: 2, claudeCodeProxy: true, clashAutostart: true })).toHaveLength(6);
    expect(restorePlan({ override: false, guard: false, netguard: false, skillLinks: 0, claudeCodeProxy: false, clashAutostart: false })).toEqual([]);
  });
});
