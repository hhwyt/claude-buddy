// L1: the fake Claude App's curl arguments and what its log says.
import { describe, expect, it } from 'vitest';
import { FAKE_TRACE_URL, fakeArgs, fakeExeName, lastTrace } from '../../../electron/core/fake-claude';
import { isClaudeProcess } from '../../../electron/core/guard';

describe('fake Claude App', () => {
  it('L-06 is named like Claude, so the guard knows it as Claude on both systems', () => {
    expect(fakeExeName('win')).toBe('claude.exe');
    expect(fakeExeName('mac')).toBe('claude');
    expect(isClaudeProcess('claude.exe', 'win')).toBe(true);
    expect(isClaudeProcess(`/Users/u/.claudebuddy/fake-claude/${fakeExeName('mac')}`, 'mac')).toBe(true);
  });

  it('L-06 asks claude.ai every 10 seconds, through the Clash port or straight out', () => {
    const viaClash = fakeArgs('http://127.0.0.1:7890');
    expect(viaClash).toEqual(expect.arrayContaining(['--rate', '6/m', '--proxy', 'http://127.0.0.1:7890']));
    expect(viaClash.at(-1)).toBe(`${FAKE_TRACE_URL}?n=[1-999999]`);
    const direct = fakeArgs(null);
    expect(direct).toEqual(expect.arrayContaining(['--noproxy', '*']));
    expect(direct).not.toContain('--proxy');
  });

  it('L-06 the log says the last exit IP, or the last error', () => {
    expect(lastTrace(null)).toEqual({ requests: 0, ip: null, error: null });
    const ok = 'fl=1\nh=claude.ai\nip=203.0.113.10\nts=1\n--- http 200\n';
    expect(lastTrace(ok)).toEqual({ requests: 1, ip: '203.0.113.10', error: null });
    const then = `${ok}curl: (7) Failed to connect to claude.ai port 443\r\n--- http 000\r\nfl=2\nip=1.2.3.4`;
    expect(lastTrace(then)).toEqual({ requests: 2, ip: null, error: 'curl: (7) Failed to connect to claude.ai port 443' });
    expect(lastTrace('--- http 000\n')).toEqual({ requests: 1, ip: null, error: '没有回应' });
  });
});
