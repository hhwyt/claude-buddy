import { describe, expect, it } from 'vitest';
import { addKill, isClaudeProcess, KILL_LOG_MAX, killTime, launchVerdict, tickVerdict } from '../../../electron/core/guard';

const base = { lockedIp: '1.1.1.1', exitIp: '1.1.1.1', systemZone: 'America/Los_Angeles', lockedZone: 'America/Los_Angeles', tzGate: true, now: Date.UTC(2026, 10, 26) };

describe('guard', () => {
  it('G-02 a different exit closes Claude', () => {
    expect(tickVerdict(base)).toEqual({ allow: true });
    expect(tickVerdict({ ...base, exitIp: '2.2.2.2' })).toEqual({ allow: false, reason: '出口 IP 漂移 · 2.2.2.2' });
    expect(tickVerdict({ ...base, lockedIp: null, exitIp: '2.2.2.2' })).toEqual({ allow: true });
  });
  it('G-03 no exit: the 30-second check leaves Claude alone, a starting Claude is stopped', () => {
    expect(tickVerdict({ ...base, exitIp: null })).toEqual({ allow: true });
    expect(launchVerdict({ ...base, exitIp: null })).toEqual({ allow: false, reason: '阻止启动 · 查不到出口 IP' });
    expect(launchVerdict({ ...base, exitIp: '2.2.2.2' }).allow).toBe(false);
    expect(launchVerdict(base)).toEqual({ allow: true });
    expect(launchVerdict({ ...base, lockedIp: null, exitIp: null })).toEqual({ allow: true });
  });
  it('G-04 with 时区检查 on, a wrong time zone keeps Claude from starting', () => {
    expect(launchVerdict({ ...base, systemZone: 'Asia/Shanghai' })).toEqual({ allow: false, reason: '阻止启动 · 时区不对' });
    expect(launchVerdict({ ...base, systemZone: 'Asia/Shanghai', tzGate: false })).toEqual({ allow: true });
    expect(launchVerdict({ ...base, systemZone: 'Asia/Shanghai', lockedZone: null })).toEqual({ allow: true });
  });
  it('E-01 the 拦截记录: newest first, bounded, short local time', () => {
    let log = addKill([], { at: 1, reason: 'a' });
    log = addKill(log, { at: 2, reason: 'b' });
    expect(log.map(k => k.reason)).toEqual(['b', 'a']);
    for (let i = 0; i < KILL_LOG_MAX + 5; i++) log = addKill(log, { at: i, reason: 'x' });
    expect(log).toHaveLength(KILL_LOG_MAX);
    expect(killTime(new Date(2026, 10, 16, 7, 14).getTime())).toBe('11-16 07:14');
  });
  it('G-02 which processes are Claude', () => {
    expect(isClaudeProcess('/Applications/Claude.app/Contents/MacOS/Claude', 'mac')).toBe(true);
    expect(isClaudeProcess('/Applications/Claude.app/Contents/Frameworks/Claude Helper.app/Contents/MacOS/Claude Helper', 'mac')).toBe(true);
    expect(isClaudeProcess('/Users/u/.local/share/claude/versions/2.1/claude', 'mac')).toBe(true);
    expect(isClaudeProcess('/Applications/ClaudeBuddy.app/Contents/MacOS/ClaudeBuddy', 'mac')).toBe(false);
    expect(isClaudeProcess('/Applications/ClaudeBuddy.app/Contents/Resources/bin/claude', 'mac')).toBe(false);
    expect(isClaudeProcess('/usr/bin/clauded', 'mac')).toBe(false);
    expect(isClaudeProcess('C:\\Users\\u\\AppData\\Local\\AnthropicClaude\\app-1\\claude.exe', 'win')).toBe(true);
    expect(isClaudeProcess('Claude.exe', 'win')).toBe(true);
    expect(isClaudeProcess('ClaudeBuddy.exe', 'win')).toBe(false);
  });
});
