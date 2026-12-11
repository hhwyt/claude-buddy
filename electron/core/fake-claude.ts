// The fake Claude App (L-06): for acceptance runs on a computer where the real Claude must not run. A copy of the
// system's own curl named claude / claude.exe in ~/.claudebuddy/fake-claude, so everything that knows Claude by name
// (the guard, the Windows netguard) treats it as Claude. It asks claude.ai/cdn-cgi/trace every 10 seconds and writes
// what came back (the exit IP, or curl's error) to trace.log there.
export const FAKE_DIR = 'fake-claude';
export const FAKE_TRACE_URL = 'https://claude.ai/cdn-cgi/trace';
/** One request every 10 seconds */
export const FAKE_RATE = '6/m';
/** Printed after every request; the trace body or curl's error comes before it */
const MARK = '--- http ';

export const fakeExeName = (os: 'mac' | 'win') => (os === 'win' ? 'claude.exe' : 'claude');

/** curl arguments. proxy: Clash's port (like Claude Code with HTTPS_PROXY); null: straight out (like the desktop app,
 *  so only TUN or the netguard rules decide where it goes) */
export function fakeArgs(proxy: string | null): string[] {
  return [
    '-sS', '--rate', FAKE_RATE, '--connect-timeout', '5', '--max-time', '10', '-w', `${MARK}%{http_code}\\n`,
    ...(proxy ? ['--proxy', proxy] : ['--noproxy', '*']),
    `${FAKE_TRACE_URL}?n=[1-999999]`,
  ];
}

export interface FakeTrace { requests: number; ip: string | null; error: string | null }

/** The last request in trace.log: the exit IP it saw, or curl's error */
export function lastTrace(log: string | null): FakeTrace {
  const blocks = (log ?? '').replace(/\r\n/g, '\n').split(MARK).slice(0, -1);
  const last = blocks.at(-1);
  if (last === undefined) return { requests: 0, ip: null, error: null };
  const ip = /^ip=(\S+)$/m.exec(last)?.[1] ?? null;
  const error = ip ? null : (/^curl: \(\d+\).*$/m.exec(last)?.[0] ?? '没有回应');
  return { requests: blocks.length, ip, error };
}
