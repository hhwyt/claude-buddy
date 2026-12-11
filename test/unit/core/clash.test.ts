import { describe, expect, it } from 'vitest';
import {
  currentProfile, FIRST_HOP, GROUP, hasOverride, LOCKED_DOMAINS, mergeIntoWork, mixedPort, nestedScalar, overrideYaml, pickPipe,
  pickSocket, PROXY_NAME, registerOverride, removeOverrides, setTopScalar, topScalar,
} from '../../../electron/core/clash';
import type { ProxyLine } from '../../../electron/core/types';

const P: ProxyLine = { server: '203.0.113.10', port: 50101, protocol: 'socks5', username: 'u"1', password: 'p"w' };
const WORK = `mixed-port: 7890
mode: rule
proxies:
  - name: US-01
    server: a
  - name: ${PROXY_NAME}
    server: old
proxy-groups:
  - name: Proxy
    type: select
  - {name: ${GROUP}, type: select}
rules:
  - DOMAIN-SUFFIX,claude.ai,${GROUP}
  - MATCH,Proxy
tun:
  enable: true
`;

describe('clash', () => {
  it('X-01 override: locked proxy through the first hop, a Claude group of exactly the proxy and REJECT, rules to the group', () => {
    const y = overrideYaml(P);
    expect(y).toContain(`server: ${P.server}`);
    expect(y).toContain('password: "p\\"w"');
    expect(y).toContain(`dialer-proxy: ${FIRST_HOP}`);
    expect(y).toMatch(new RegExp(`- name: ${GROUP}\\n\\s+type: select\\n\\s+proxies:\\n\\s+- ${PROXY_NAME}\\n\\s+- REJECT`));
    for (const d of LOCKED_DOMAINS) expect(y).toContain(`DOMAIN-SUFFIX,${d},${GROUP}`);
    expect(overrideYaml({ ...P, protocol: 'http' })).not.toContain('udp: true');
  });

  it('F-02 merge into the running config: ours first, earlier copies dropped, the rest kept', () => {
    const out = mergeIntoWork(WORK, P)!;
    expect(out.match(new RegExp(`name: ${PROXY_NAME}`, 'g'))).toHaveLength(1);
    expect(out).not.toContain('server: old');
    expect(out.indexOf(`name: ${PROXY_NAME}`)).toBeLessThan(out.indexOf('name: US-01'));
    expect(out).toContain('- MATCH,Proxy');
    expect(out.match(/DOMAIN-SUFFIX,claude.ai,Claude/g)).toHaveLength(1);
    expect(out).toContain('tun:\n  enable: true');
    // merging twice changes nothing more
    expect(mergeIntoWork(out, P)).toBe(out);
    // removing (restore): our items gone, empty lists written as []
    const removed = mergeIntoWork(out, null)!;
    expect(removed).not.toContain(PROXY_NAME);
    expect(mergeIntoWork(`proxies: []\nproxy-groups:\nrules:\n  - DOMAIN-SUFFIX,x.com,${GROUP}\n`, null)).toBe('proxies: []\nproxy-groups: []\nrules: []\n');
    expect(mergeIntoWork('mode: rule\n', P)).toBeNull();
  });

  it('R-01 override.yaml: register once, remove ours and the retired ones', () => {
    const one = registerOverride(null, 5);
    expect(hasOverride(one)).toBe(true);
    expect(registerOverride(one, 6)).toBe(one);
    const withOld = `items:\n  - id: residential-ip\n    name: 住宅 IP\n  - id: mine\n    name: x\n`;
    const both = registerOverride(withOld, 7);
    const cleaned = removeOverrides(both, ['claudebuddy', 'residential-ip']);
    expect(cleaned).toContain('id: mine');
    expect(hasOverride(cleaned)).toBe(false);
    expect(hasOverride(cleaned, 'residential-ip')).toBe(false);
    expect(removeOverrides(one, ['claudebuddy'])).toContain('items: []');
    expect(hasOverride(null)).toBe(false);
  });

  it('T-02 settings: ports, nested values, top-level edits, profiles, controller sockets', () => {
    expect(mixedPort(WORK)).toBe(7890);
    expect(mixedPort('mixed-port: x')).toBe(7890);
    expect(mixedPort(null)).toBe(7890);
    expect(topScalar('a: "b" # c', 'a')).toBe('b');
    expect(topScalar(null, 'a')).toBeNull();
    expect(nestedScalar(WORK, 'tun', 'enable')).toBe('true');
    expect(nestedScalar(WORK, 'dns', 'enable')).toBeNull();
    expect(nestedScalar('sysProxy:\n  mode: x\nother: 1', 'sysProxy', 'enable')).toBeNull();
    expect(setTopScalar('autoSetDNS: true\nx: 1\n', 'autoSetDNS', 'false')).toBe('autoSetDNS: false\nx: 1\n');
    expect(setTopScalar('x: 1', 'autoSetDNS', 'false')).toBe('x: 1\nautoSetDNS: false\n');
    expect(setTopScalar('originDNS: a\nx: 1\n', 'originDNS', null)).toBe('x: 1\n');
    expect(currentProfile('current: abc\nitems: []')).toBe('abc');
    expect(currentProfile('current: null')).toBeNull();
    expect(currentProfile(null)).toBeNull();
    expect(pickSocket(['mihomo-party-helper.sock', 'mihomo-party-501-90.sock', 'mihomo-party-501-945.sock', 'x'])).toBe('mihomo-party-501-945.sock');
    expect(pickSocket([])).toBeNull();
    expect(pickPipe(['other', 'MihomoParty\\mihomo-service', 'MihomoParty\\mihomo-admin-hwy-10', 'MihomoParty\\mihomo-admin-hwy-912', 'MihomoParty\\mihomo-admin-test-99999'], 'HWY')).toBe('MihomoParty\\mihomo-admin-hwy-912');
    expect(pickPipe([], 'hwy')).toBeNull();
    // not run as administrator: the pipe says user instead of admin
    expect(pickPipe(['MihomoParty\\mihomo-user-hwy-29324'], 'hwy')).toBe('MihomoParty\\mihomo-user-hwy-29324');
  });
});

import { setNestedScalar } from '../../../electron/core/clash';
describe('clash settings edits', () => {
  it('F-01 nested settings (sysProxy.enable) are set in place or added', () => {
    expect(setNestedScalar('sysProxy:\n  enable: false\n  mode: auto\nx: 1\n', 'sysProxy', 'enable', 'true')).toBe('sysProxy:\n  enable: true\n  mode: auto\nx: 1\n');
    expect(setNestedScalar('sysProxy:\n  mode: auto\n', 'sysProxy', 'enable', 'true')).toBe('sysProxy:\n  enable: true\n  mode: auto\n');
    expect(setNestedScalar('x: 1\n', 'sysProxy', 'enable', 'true')).toBe('x: 1\nsysProxy:\n  enable: true\n');
    expect(setNestedScalar('', 'sysProxy', 'enable', 'true')).toBe('sysProxy:\n  enable: true\n');
  });
});
