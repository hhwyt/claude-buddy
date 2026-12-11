// The real Runner: spawn without a shell (arguments are never parsed by one), optional stdin, a timeout.
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import type { Runner } from './types';

export const runCommand: Runner = (cmd, args, opts = {}) => new Promise(resolve => {
  let stdout = '', stderr = '';
  let child;
  try {
    child = spawn(cmd, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (e) {
    resolve({ code: 127, stdout: '', stderr: String(e) });
    return;
  }
  const timer = setTimeout(() => child.kill('SIGKILL'), opts.timeoutMs ?? 60_000);
  child.stdout.on('data', (c: Buffer) => { stdout += c.toString('utf8'); });
  child.stderr.on('data', (c: Buffer) => { stderr += c.toString('utf8'); });
  child.on('error', e => { clearTimeout(timer); resolve({ code: 127, stdout, stderr: stderr || String(e) }); });
  child.on('close', code => { clearTimeout(timer); resolve({ code: code ?? 1, stdout, stderr }); });
  if (opts.input !== undefined) child.stdin.end(opts.input); else child.stdin.end();
});

/** Starts a program that outlives this one (L-06), its output appended to logFile; the pid, null when it did not start */
export function spawnDetached(cmd: string, args: string[], logFile: string): Promise<number | null> {
  return new Promise(resolve => {
    let out: number;
    try { out = fs.openSync(logFile, 'a'); } catch { resolve(null); return; }
    try {
      const child = spawn(cmd, args, { detached: true, windowsHide: true, stdio: ['ignore', out, out] });
      child.on('error', () => resolve(null));
      child.on('spawn', () => { child.unref(); resolve(child.pid ?? null); });
    } catch { resolve(null); } finally { fs.closeSync(out); }
  });
}
