// A healthy set of facts for checks tests; each test changes what it is about.
import type { Facts } from '../../../electron/core/checks';

export const LOCKED = '203.0.113.10';
export const healthy = (over: Partial<Facts> = {}): Facts => ({
  lockedIp: LOCKED, lockedZone: 'America/Los_Angeles', direct: '198.51.100.17', cloudflare: LOCKED, claude: LOCKED,
  clash: { installed: true, running: true, mode: 'rule', tun: true, sysProxy: true },
  group: { now: 'Claude-住宅', members: ['Claude-住宅', 'REJECT'] },
  systemZone: 'America/Los_Angeles', browserZone: 'America/Los_Angeles', ip30: 1, webrtc: ['104.28.1.1'],
  systemDns: ['8.8.8.8'], dnsMode: 'fake-ip', clockSkew: 0.2, browserLangs: ['en-US'], systemLang: 'zh-Hans-CN',
  claudeai: { ok: true, ms: 400 }, tzGate: true, os: 'mac', ...over,
});
