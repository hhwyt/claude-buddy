// 真机 on macOS (L-05, X-02, X-03 and the 真机 rows of G, F, U, R). Run in the test account only; each test says what
// it changes and puts it back. Results and screenshots go to test/real/out/ for the acceptance report.
import { expect, test } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';

const APP = '/Applications/ClaudeBuddy.app';
const CLI = `${APP}/Contents/Resources/bin/claude-buddy`;
const OUT = path.join(__dirname, 'out');
const HOME = os.homedir();
const run = (cmd: string, args: string[], timeout = 120_000) => {
  try { return { code: 0, out: execFileSync(cmd, args, { encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'pipe'] }) }; }
  catch (e) { const x = e as { status?: number; stdout?: string; stderr?: string }; return { code: x.status ?? 1, out: `${x.stdout ?? ''}${x.stderr ?? ''}` }; }
};
const cli = (...args: string[]) => run(CLI, args, 5 * 60_000);
const state = () => JSON.parse(fs.readFileSync(path.join(HOME, '.claudebuddy', 'state.json'), 'utf8'));
const guard = () => JSON.parse(fs.readFileSync(path.join(HOME, '.claudebuddy', 'guard.json'), 'utf8'));
const port = () => Number(/^mixed-port:\s*(\d+)/m.exec(fs.readFileSync(path.join(HOME, 'Library/Application Support/mihomo-party/work/config.yaml'), 'utf8'))?.[1] ?? 7890);
const trace = () => run('/usr/bin/curl', ['-s', '-m', '15', '-x', `http://127.0.0.1:${port()}`, 'https://claude.ai/cdn-cgi/trace']);
const socket = () => {
  const name = fs.readdirSync('/tmp').filter(n => new RegExp(`^mihomo-party-${process.getuid!()}-\\d+\\.sock$`).test(n)).sort().pop();
  return name ? `/tmp/${name}` : null;
};
const controller = (method: string, p: string, body?: unknown) => new Promise<{ status: number; json: any }>(resolve => {
  const s = socket();
  if (!s) { resolve({ status: 0, json: null }); return; }
  const data = body === undefined ? undefined : JSON.stringify(body);
  const req = http.request({ socketPath: s, path: p, method, headers: data ? { 'content-type': 'application/json' } : {} }, res => {
    let t = ''; res.on('data', c => { t += c; }); res.on('end', () => { let json = null; try { json = JSON.parse(t); } catch { /* none */ } resolve({ status: res.statusCode ?? 0, json }); });
  });
  req.on('error', () => resolve({ status: 0, json: null }));
  if (data) req.write(data);
  req.end();
});
const claudeRunning = () => run('/usr/bin/pgrep', ['-f', '/Applications/Claude.app/Contents/MacOS/Claude']).code === 0;
const screenshot = (name: string) => { fs.mkdirSync(OUT, { recursive: true }); run('/usr/sbin/screencapture', ['-x', path.join(OUT, `${name}.png`)]); };
const note = (line: string) => { fs.mkdirSync(OUT, { recursive: true }); fs.appendFileSync(path.join(OUT, 'report.md'), `${line}\n`); };

test.beforeAll(() => {
  expect(process.env.CLAUDEBUDDY_REAL, 'only in the dedicated test account: CLAUDEBUDDY_REAL=1').toBe('1');
  expect(fs.existsSync(CLI), 'ClaudeBuddy installed in /Applications').toBe(true);
});

test('L-05 set up from the 开始 prompt by another AI: claude-buddy status says configured, the exit is the locked IP, ippure.com/claude passes', async () => {
  const status = cli('status');
  note(`## L-05\n\n\`\`\`\n${status.out}\n\`\`\``);
  expect(status.out).toContain('结论：已配好');
  const t = trace();
  expect(t.out).toContain(`ip=${state().lockedIp}`);
  expect(t.out).toContain('loc=US');
  // the browser view of the same thing: opened in Safari, screenshot kept for the report
  run('/usr/bin/open', ['-a', 'Safari', 'https://ippure.com/claude']);
  await new Promise(r => setTimeout(r, 15_000));
  screenshot('L-05-ippure');
  const check = cli('check');
  note(`\`\`\`\n${check.out}\n\`\`\``);
  expect(check.code).toBe(0);
});

test('X-01 the firewall rules are in place for every Claude program (LuLu)', () => {
  const r = run(`${APP}/Contents/Resources/netguard/claude-netguard`, ['status']);
  note(`## X-01\n\n\`\`\`\n${r.out}\n\`\`\``);
  expect(r.code).toBe(0);
  expect(r.out).toContain('已受保护');
});

test('X-02 Clash Party quit: Claude cannot connect, other programs still can', async () => {
  run('/usr/bin/osascript', ['-e', 'quit app "Clash Party"']);
  try {
    await expect.poll(() => run('/usr/bin/pgrep', ['-f', 'Clash Party.app/Contents/MacOS']).code, { timeout: 30_000 }).not.toBe(0);
    // another program goes straight out
    expect(run('/usr/bin/curl', ['-s', '-m', '15', '-o', '/dev/null', '-w', '%{http_code}', 'https://www.baidu.com']).out).toBe('200');
    // Claude Code (Anthropic-signed) cannot reach Anthropic: no proxy to go through, and the direct path is blocked
    const claudeCode = [path.join(HOME, '.local/bin/claude'), '/usr/local/bin/claude', '/opt/homebrew/bin/claude'].find(f => fs.existsSync(f));
    if (claudeCode) {
      const r = run(claudeCode, ['-p', 'ping'], 90_000);
      note(`## X-02\n\nClaude Code without Clash Party:\n\`\`\`\n${r.out.slice(0, 2000)}\n\`\`\``);
      expect(r.code).not.toBe(0);
    }
    // Claude desktop: opened, it cannot load (screenshot for the report)
    run('/usr/bin/open', ['-a', 'Claude']);
    await new Promise(r => setTimeout(r, 20_000));
    screenshot('X-02-claude-without-clash');
  } finally {
    run('/usr/bin/osascript', ['-e', 'quit app "Claude"']);
    run('/usr/bin/open', ['-a', 'Clash Party']);
    await new Promise(r => setTimeout(r, 15_000));
  }
});

test('X-03 / G-02 a drifted exit: the guard closes Claude within 30 s, keeps it closed, and no Claude connection leaves by another exit first', async () => {
  // Drift = ClaudeBuddy's rules gone from the running core (as if another tool rewrote the config). Put back at the end.
  const work = path.join(HOME, 'Library/Application Support/mihomo-party/work/config.yaml');
  const original = fs.readFileSync(work, 'utf8');
  const stripped = original.split('\n').filter(l => !/Claude(-住宅)?$|,Claude$/.test(l)).join('\n');
  const leaks: string[] = [];
  let watching = true;
  try {
    run('/usr/bin/open', ['-a', 'Claude']);
    await expect.poll(claudeRunning, { timeout: 60_000 }).toBe(true);
    fs.writeFileSync(work, stripped);
    await controller('PUT', '/configs?force=true', { path: work });
    // every Claude connection the core sees from now on must not leave by another exit
    void (async () => {
      while (watching) {
        const c = await controller('GET', '/connections');
        for (const x of c.json?.connections ?? []) {
          const proc = String(x.metadata?.processPath ?? '');
          if (/Claude\.app|\/claude$/.test(proc) && !(x.chains ?? []).includes('Claude-住宅')) leaks.push(`${proc} → ${x.metadata?.host} via ${(x.chains ?? []).join(' > ')}`);
        }
        await new Promise(r => setTimeout(r, 100));
      }
    })();
    await expect.poll(claudeRunning, { timeout: 45_000, intervals: [500] }).toBe(false);
    expect(guard().blocked).toContain('出口 IP 漂移');
    // started again: closed at once
    run('/usr/bin/open', ['-a', 'Claude']);
    await new Promise(r => setTimeout(r, 5000));
    expect(claudeRunning()).toBe(false);
    screenshot('X-03-blocked');
  } finally {
    watching = false;
    fs.writeFileSync(work, original);
    await controller('PUT', '/configs?force=true', { path: work });
    cli('fix', 'node');
  }
  note(`## X-03\n\nClaude connections by another exit while the guard closed it: ${leaks.length}\n${leaks.slice(0, 20).join('\n')}`);
  expect(leaks).toEqual([]);
});

test('G-04 with 时区检查 on, Shanghai time keeps Claude from starting', async () => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  run('/usr/bin/osascript', ['-e', 'do shell script "/usr/sbin/systemsetup -settimezone Asia/Shanghai" with administrator privileges'], 5 * 60_000);
  try {
    run('/usr/bin/open', ['-a', 'Claude']);
    await new Promise(r => setTimeout(r, 8000));
    expect(claudeRunning()).toBe(false);
    screenshot('G-04-tz-blocked');
  } finally {
    run('/usr/bin/osascript', ['-e', `do shell script "/usr/sbin/systemsetup -settimezone ${zone}" with administrator privileges`], 5 * 60_000);
  }
});

test('G-01 the guard runs with the window closed and comes back after it is killed', async () => {
  expect(fs.existsSync(path.join(HOME, 'Library/LaunchAgents/app.claudebuddy.guard.plist'))).toBe(true);
  const before = guard().pid;
  run('/bin/kill', [String(before)]);
  await expect.poll(() => guard().pid, { timeout: 60_000 }).not.toBe(before);
  await expect.poll(() => Date.now() - guard().tickAt, { timeout: 60_000 }).toBeLessThan(40_000);
});

test('F-02 a Clash fix closes Claude first, is hot-reloaded (Clash Party keeps its pid) and checked before Claude may run', async () => {
  const clashPid = run('/usr/bin/pgrep', ['-f', 'Clash Party.app/Contents/MacOS']).out.trim();
  run('/usr/bin/open', ['-a', 'Claude']);
  await expect.poll(claudeRunning, { timeout: 60_000 }).toBe(true);
  const r = cli('fix', 'node');
  note(`## F-02\n\n\`\`\`\n${r.out}\n\`\`\``);
  expect(r.code).toBe(0);
  expect(claudeRunning()).toBe(false);
  expect(run('/usr/bin/pgrep', ['-f', 'Clash Party.app/Contents/MacOS']).out.trim()).toBe(clashPid);
});

test('S-03 the window shows 保护 by itself once setup is done, and the 开始 prompt is what the skill expects', async () => {
  const child = spawn(`${APP}/Contents/MacOS/ClaudeBuddy`, [], { detached: true, stdio: 'ignore' });
  child.unref();
  await new Promise(r => setTimeout(r, 15_000));
  screenshot('S-03-protect');
  expect(fs.readFileSync(path.join(HOME, '.claudebuddy', 'skill', 'SKILL.md'), 'utf8')).toContain('name: claudebuddy');
});

test('R-01 一键还原 removes ClaudeBuddy\'s rules, guard, firewall rules and skill links; Claude and Clash Party stay', async () => {
  const r = cli('restore');
  note(`## R-01\n\n\`\`\`\n${r.out}\n\`\`\``);
  expect(r.out).toContain('结论：已还原');
  expect(fs.existsSync(path.join(HOME, 'Library/LaunchAgents/app.claudebuddy.guard.plist'))).toBe(false);
  expect(fs.existsSync('/Applications/Claude.app')).toBe(true);
  expect(fs.existsSync('/Applications/Clash Party.app')).toBe(true);
  expect(fs.readFileSync(path.join(HOME, 'Library/Application Support/mihomo-party/override.yaml'), 'utf8')).not.toContain('claudebuddy');
});
