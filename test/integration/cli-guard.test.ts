import * as fs from 'node:fs';
import * as path from 'node:path';
// L2: `claude-buddy` and the guard loop on the sandbox platform against the fake world.
import { afterEach, describe, expect, it } from 'vitest';
import { runCli, USAGE } from '../../electron/cli/claude-buddy';
import { otherGuardAlive, startGuard } from '../../electron/main/guard-daemon';
import { boundRig, rig } from '../helpers/rig';
import { OTHER, RESIDENTIAL } from '../fakes/world.mjs';

type Rig = Awaited<ReturnType<typeof rig>>;
let r: Rig | null = null;
afterEach(async () => { await r?.close(); r = null; });

async function cli(rr: Rig, ...argv: string[]) {
  const out: string[] = [];
  const code = await runCli(argv, rr.engine, { out: t => out.push(t), openUrl: async u => { rr.opened.push(u); } });
  return { code, text: out.join('\n'), last: out.join('\n').trim().split('\n').at(-1)! };
}

describe('claude-buddy', () => {
  it('L-01 status / check print one table with the conclusion on the last line, exit code says whether it passed', async () => {
    r = await boundRig();
    await cli(r, 'setup');
    const status = await cli(r, 'status');
    expect(status.text).toContain(`锁定 IP`);
    expect(status.text).toContain(RESIDENTIAL);
    expect(status.last).toBe('结论：已配好，Claude 只走锁定 IP。');
    expect(status.code).toBe(0);
    const check = await cli(r, 'check');
    expect(check.text.split('\n').filter(l => /^(直连出口|claude\.ai)/.test(l))).toHaveLength(2);
    expect(check.last).toBe('结论：全部通过，可以打开 Claude 了。');
    r.world.state.group.now = 'REJECT';
    const bad = await cli(r, 'check');
    expect(bad.code).toBe(1);
    expect(bad.last).toContain('项异常');
  });

  it('L-01 setup, fix, renew, sync, restore; usage on anything else', async () => {
    r = await rig({ os: { prompts: ['DJ0001-01', 'tok_fake_0123456789'] } });
    const fresh = await cli(r, 'status');
    expect(fresh.code).toBe(1);
    expect(fresh.last).toContain('还没配好');
    const setup = await cli(r, 'setup', '--order');
    expect(setup.text).toContain('已绑定订单');
    expect(setup.last).toContain('全部配好了');
    expect((await cli(r, 'fix')).text).toContain('claude-buddy fix netguard');
    expect((await cli(r, 'fix', 'nope')).code).toBe(2);
    const dns = await cli(r, 'fix', 'dns');
    expect(dns.last).toBe('结论：先问用户，同意后运行 claude-buddy fix dns --yes');
    expect((await cli(r, 'fix', 'dns', '--yes')).code).toBe(0);
    expect((await cli(r, 'fix', 'clash')).last).toBe('结论：完成');
    const renew = await cli(r, 'renew');
    expect(renew.code).toBe(0);
    expect(r.opened.at(-1)).toBe('https://shop.humanslive.ai/me/wallet');
    expect((await cli(r, 'sync')).code).toBe(0);
    expect((await cli(r, 'restore')).last).toBe('结论：已还原');
    expect((await cli(r)).text).toBe(USAGE);
    const failed = await cli(r, 'setup', '--own');
    expect(failed.code).toBe(1);
  });

  it('L-02 claude-buddy never takes a secret as an argument: every one comes from a local input box', async () => {
    r = await rig({ os: { prompts: ['DJ0001-01', 'tok_fake_0123456789'] } });
    const out = await cli(r, 'setup', '--order', 'tok_fake_0123456789');
    expect(out.text).not.toContain('tok_fake_0123456789');
    expect(r.actions().filter(a => a.startsWith('prompt hidden'))).toHaveLength(1);
    expect(USAGE).not.toMatch(/--token|--password/);
  });

  it('L-06 claude-buddy fake-claude start / status / stop, --direct passed through; anything else is usage', async () => {
    r = await rig({ os: { netguard: true } });
    fs.writeFileSync(path.join(r.root, 'system-curl'), 'curl');
    expect(USAGE).toContain('claude-buddy fake-claude start|stop|status');
    const start = await cli(r, 'fake-claude', 'start', '--direct');
    expect(start.code).toBe(0);
    expect(r.actions()).toContain('start claude --noproxy *');
    const status = await cli(r, 'fake-claude', 'status');
    expect(status.code).toBe(0);
    expect(status.text).toContain('直接连');
    expect((await cli(r, 'fake-claude', 'stop')).last).toBe('结论：完成');
    expect((await cli(r, 'fake-claude', 'status')).code).toBe(1);
    expect((await cli(r, 'fake-claude')).code).toBe(2);
    expect((await cli(r, 'fake-claude', 'run')).text).toBe(USAGE);
  });

  it('L-01 renew without a shop order points at where the IP was bought', async () => {
    r = await rig({ os: { prompts: ['1.2.3.4:1080:u:p'] } });
    await cli(r, 'setup', '--own');
    expect((await cli(r, 'renew')).code).toBe(1);
  });
});

describe('guard loop', () => {
  it('G-01 the guard runs on its own: checks every 30 s and looks at every Claude that starts', async () => {
    r = await boundRig();
    const loop = startGuard(r.engine, r.rt.platform, { tickMs: 1e9, watchMs: 1e9, pid: 4242 });
    try {
      expect(r.store.guard().pid).toBe(4242);
      await loop.tick();
      expect(r.store.guard().exitIp).toBe(RESIDENTIAL);
      r.setOs({ processes: [{ pid: 31, command: '/Applications/Claude.app/Contents/MacOS/Claude' }] });
      await loop.watch();
      expect(r.actions()).toContain('pause 31');
      // a helper of the same start is let through without another check
      r.setOs({ processes: [{ pid: 31, command: '/Applications/Claude.app/Contents/MacOS/Claude' }, { pid: 32, command: '/Applications/Claude.app/Contents/Frameworks/Claude Helper.app/Contents/MacOS/Claude Helper' }] });
      await loop.watch();
      expect(r.actions()).not.toContain('pause 32');
      await loop.watch();
      // drift: the next tick closes Claude
      r.world.state.group.now = 'US-01';
      await loop.tick();
      expect(r.store.guard().blocked).toBe(`出口 IP 漂移 · ${OTHER}`);
      r.setOs({ processes: [{ pid: 33, command: '/Users/u/.local/bin/claude' }] });
      await loop.watch();
      expect(r.actions()).toContain('kill 33');
    } finally { loop.stop(); }
  });

  it('G-01 a second guard does not start while the first is alive', () => {
    expect(otherGuardAlive(process.pid, 1)).toBe(true);
    expect(otherGuardAlive(process.pid, process.pid)).toBe(false);
    expect(otherGuardAlive(null, 1)).toBe(false);
    expect(otherGuardAlive(2 ** 22 + 12345, 1)).toBe(false);
  });
});
