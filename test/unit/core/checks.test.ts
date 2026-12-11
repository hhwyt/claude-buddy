import { describe, expect, it } from 'vitest';
import { badCount, evaluate, protectView } from '../../../electron/core/checks';
import { healthy, LOCKED } from './facts';

const NOW = Date.UTC(2026, 10, 26, 12);
const ctx = { netguard: true, daysLeft: 18, ip30: 1, tzGate: true, lockedZone: 'America/Los_Angeles' };
const by = (rows: ReturnType<typeof evaluate>, id: string) => rows.find(r => r.id === id)!;

describe('checks', () => {
  it('T-02 fifteen checks, each with an ⓘ, all passing on a healthy computer', () => {
    const rows = evaluate(healthy(), NOW);
    expect(rows.map(r => r.label)).toEqual(['直连出口', 'Cloudflare 出口', 'Claude 出口', 'Clash Party', 'Claude 代理组', '时区', '浏览器时区',
      '近 30 天 IP', 'WebRTC', 'DNS', 'DNS 模式', '时钟', '浏览器语言', '系统语言', 'claude.ai']);
    expect(rows.every(r => r.tip.length > 0)).toBe(true);
    expect(badCount(rows)).toBe(0);
    expect(rows.filter(r => r.status === 'risk')).toEqual([]);
    expect(by(rows, 'sysLang').value).toBe('中文');
    expect(by(rows, 'clash').value).toBe('规则模式 · TUN · 系统代理');
    expect(by(rows, 'claudeai').value).toBe('可访问 · 0.4s');
    expect(protectView(rows, ctx)).toMatchObject({ word: 'LOCKED', title: '保护中', line: '', fix: null });
  });

  it('T-03 Cloudflare and Claude exits must equal the locked IP', () => {
    const rows = evaluate(healthy({ cloudflare: '198.51.100.77', claude: null }), NOW);
    expect(by(rows, 'cloudflare')).toMatchObject({ status: 'bad', value: `198.51.100.77（应为 ${LOCKED}）`, fix: 'node' });
    expect(by(rows, 'claude')).toMatchObject({ status: 'bad', value: '查不到', fix: 'node' });
    expect(by(evaluate(healthy({ lockedIp: null }), NOW), 'claude').status).toBe('info');
  });

  it('T-03 30-day IP count: 1 passes, 2–6 risk, 7+ bad', () => {
    expect(by(evaluate(healthy({ ip30: 1 }), NOW), 'ip30').status).toBe('ok');
    expect(by(evaluate(healthy({ ip30: 2 }), NOW), 'ip30').status).toBe('risk');
    expect(by(evaluate(healthy({ ip30: 6 }), NOW), 'ip30').status).toBe('risk');
    expect(by(evaluate(healthy({ ip30: 7 }), NOW), 'ip30').status).toBe('bad');
    expect(by(evaluate(healthy({ ip30: 0 }), NOW), 'ip30').status).toBe('wait');
  });

  it('T-02 every failing row explains itself and says how to fix', () => {
    const rows = evaluate(healthy({
      clash: { installed: true, running: true, mode: 'global', tun: false, sysProxy: false }, group: { now: 'US-01', members: ['Claude-住宅', 'REJECT'] },
      systemZone: 'Asia/Shanghai', browserZone: 'Asia/Shanghai', webrtc: ['198.51.100.17'], systemDns: ['114.114.114.114'],
      dnsMode: 'redir-host', clockSkew: -45, browserLangs: ['zh-CN', 'en'], claudeai: { ok: false, ms: null }, os: 'win',
    }), NOW);
    expect(by(rows, 'clash')).toMatchObject({ status: 'bad', value: '全局模式' });
    expect(by(rows, 'group')).toMatchObject({ status: 'bad', value: '被改成「US-01」', fix: 'node' });
    expect(by(rows, 'tz')).toMatchObject({ status: 'bad', fix: 'tz' });
    expect(by(rows, 'webrtc')).toMatchObject({ status: 'bad', value: '泄露 · 198.51.100.17' });
    expect(by(rows, 'dns')).toMatchObject({ status: 'bad', value: '泄露 · 114.114.114.114', fix: 'dns' });
    expect(by(rows, 'dnsMode').status).toBe('risk');
    expect(by(rows, 'clock')).toMatchObject({ status: 'bad', value: '偏差 45 秒' });
    expect(by(rows, 'browserLang').status).toBe('risk');
    expect(by(rows, 'claudeai')).toMatchObject({ status: 'bad', fix: 'node' });
    expect(rows.filter(r => r.status === 'bad' || r.status === 'risk').every(r => r.aiHint)).toBe(true);
    expect(by(rows, 'clock').aiHint).toContain('w32tm');
    // other shapes of the same rows
    expect(by(evaluate(healthy({ group: null }), NOW), 'group').value).toBe('没有 Claude 代理组');
    expect(by(evaluate(healthy({ group: { now: 'Claude-住宅', members: ['Claude-住宅', 'DIRECT'] } }), NOW), 'group').value).toBe('组里多了「DIRECT」');
    expect(by(evaluate(healthy({ group: { now: null, members: [] } }), NOW), 'group').value).toBe('被改成「—」');
    expect(by(evaluate(healthy({ clash: { installed: true, running: true, mode: 'rule', tun: false, sysProxy: false } }), NOW), 'clash').status).toBe('risk');
    expect(by(evaluate(healthy({ clash: { installed: true, running: true, mode: null, tun: false, sysProxy: false } }), NOW), 'clash').value).toBe('模式未知');
    expect(by(evaluate(healthy({ clash: { installed: true, running: true, mode: 'direct', tun: true, sysProxy: false } }), NOW), 'clash').value).toBe('直连模式 · TUN');
    expect(by(evaluate(healthy({ clockSkew: 5 }), NOW), 'clock').status).toBe('risk');
    expect(by(evaluate(healthy({ clockSkew: null }), NOW), 'clock').status).toBe('wait');
    expect(by(evaluate(healthy({ webrtc: null }), NOW), 'webrtc').status).toBe('info');
    expect(by(evaluate(healthy({ tzGate: false, systemZone: 'Asia/Shanghai' }), NOW), 'tz').status).toBe('risk');
    expect(by(evaluate(healthy({ lockedZone: null }), NOW), 'tz').status).toBe('info');
    expect(by(evaluate(healthy({ direct: null, browserLangs: [], systemLang: 'en-US', claudeai: { ok: true, ms: null } }), NOW), 'direct').value).toBe('查不到');
    expect(by(evaluate(healthy({ browserLangs: [] }), NOW), 'browserLang').value).toBe('—');
    expect(by(evaluate(healthy({ systemLang: 'en-US' }), NOW), 'sysLang').value).toBe('en-US');
    expect(by(evaluate(healthy({ claudeai: { ok: true, ms: null } }), NOW), 'claudeai').value).toBe('可访问');
    expect(by(evaluate(healthy({ dnsMode: null }), NOW), 'dnsMode').status).toBe('wait');
  });

  it('P-02 Clash not running: 未保护, plain sentence, one-click fix; everything that needs Clash waits', () => {
    const rows = evaluate(healthy({ clash: { installed: true, running: false, mode: null, tun: false, sysProxy: false }, claudeai: { ok: false, ms: null } }), NOW);
    expect(by(rows, 'cloudflare')).toMatchObject({ status: 'bad', fix: 'clash' });
    expect(by(rows, 'group').status).toBe('wait');
    expect(by(rows, 'dns').status).toBe('wait');
    expect(by(rows, 'webrtc').status).toBe('wait');
    expect(by(rows, 'claudeai').fix).toBe('clash');
    expect(protectView(rows, ctx)).toMatchObject({ word: 'BLOCKED', title: '未保护', line: '代理断了，已暂停 Claude', fix: { kind: 'clash', label: '打开 Clash Party' } });
    const missing = evaluate(healthy({ clash: { installed: false, running: false, mode: null, tun: false, sysProxy: false }, claudeai: { ok: false, ms: null } }), NOW);
    expect(by(missing, 'clash').value).toBe('没装');
    expect(by(missing, 'cloudflare').fix).toBeUndefined();
    expect(by(missing, 'claudeai').fix).toBeUndefined();
    expect(protectView(missing, ctx).fix).toBeNull();
  });

  it('P-02 drift and time zone block with 已拦截; risks warn', () => {
    expect(protectView(evaluate(healthy({ claude: '1.1.1.1' }), NOW), ctx)).toMatchObject({ word: 'BLOCKED', title: '已拦截', line: 'Claude 的 IP 变了，已暂停 Claude', fix: { kind: 'node' } });
    expect(protectView(evaluate(healthy({ systemZone: 'Asia/Shanghai' }), NOW), ctx)).toMatchObject({ title: '已拦截', line: '电脑看起来不在美国，已暂停 Claude', fix: { kind: 'tz', label: '改成洛杉矶时区' } });
    const tzSoft = evaluate(healthy({ systemZone: 'Asia/Shanghai', tzGate: false }), NOW);
    expect(protectView(tzSoft, { ...ctx, tzGate: false })).toMatchObject({ word: 'WARNING', line: '电脑看起来不在美国', fix: { kind: 'tz' } });
    expect(protectView(tzSoft, { ...ctx, tzGate: false, lockedZone: null }).fix?.label).toBe('一键修复');
    expect(protectView(evaluate(healthy({ systemDns: ['223.5.5.5'] }), NOW), ctx)).toMatchObject({ word: 'WARNING', fix: { kind: 'dns', label: '一键修复' } });
    expect(protectView(evaluate(healthy(), NOW), { ...ctx, netguard: false })).toMatchObject({ line: '代理断了会漏出真实 IP', fix: { kind: 'netguard', label: '打开防直连' } });
    expect(protectView(evaluate(healthy(), NOW), { ...ctx, daysLeft: 3 })).toMatchObject({ line: 'IP 3 天后到期', fix: null });
    expect(protectView(evaluate(healthy(), NOW), { ...ctx, daysLeft: -1 }).line).toBe('IP 已到期');
    expect(protectView(evaluate(healthy({ browserLangs: ['zh-CN'] }), NOW), ctx)).toMatchObject({ word: 'WARNING', line: '浏览器语言有风险', fix: null });
    expect(protectView(evaluate(healthy({ clockSkew: 5 }), NOW), ctx).line).toBe('时钟有风险');
    expect(protectView(evaluate(healthy({ webrtc: ['198.51.100.17'] }), NOW), ctx).line).toBe('WebRTC有风险');
    expect(protectView(evaluate(healthy({ claudeai: { ok: false, ms: null } }), NOW), ctx)).toMatchObject({ fix: { kind: 'node', label: '一键修复' } });
  });

  it('P-04 a line whose IP changes says how many IPs in 30 days', () => {
    const rows = evaluate(healthy({ ip30: 9 }), NOW);
    expect(protectView(rows, { ...ctx, ip30: 9 })).toMatchObject({ word: 'WARNING', line: '30 天换了 9 个 IP', rotating: true, fix: null });
  });
});
