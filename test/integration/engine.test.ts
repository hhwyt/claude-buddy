// L2: the engine against the fake world and the sandbox platform.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { boundRig, rig } from '../helpers/rig';
import { EXPIRES_ON, OTHER, RESIDENTIAL, TOKEN } from '../fakes/world.mjs';

type Rig = Awaited<ReturnType<typeof rig>>;
let r: Rig | null = null;
afterEach(async () => { await r?.close(); r = null; });

describe('engine: binding and setup', () => {
  it('L-04 HumansLive order: order number and API token typed in local input boxes; the token never lands in a file in plain text', async () => {
    r = await boundRig();
    expect((r as any).bound.lines.join('\n')).toContain(`已绑定订单 DJ0001-01：${RESIDENTIAL}`);
    const s = r.store.load();
    expect(s).toMatchObject({ source: 'token', lockedIp: RESIDENTIAL, lockedZone: 'America/Los_Angeles', lockedCity: 'Los Angeles', lockedType: 'residential', expiresOn: EXPIRES_ON });
    expect(r.actions().filter(a => a.startsWith('prompt'))).toEqual(['prompt plain 订单号', 'prompt hidden 发货内容里「API 令牌」那一行冒号后面的内容']);
    const raw = fs.readFileSync(path.join(r.paths.buddyDir, 'state.json'), 'utf8');
    expect(raw).not.toContain(TOKEN);
    expect(raw).not.toContain('pw-secret-9');
    expect(r.store.open(s.secret)).toBe(TOKEN);
  });

  it('Z-01 state and keys are owner-only (0600 files in a 0700 folder)', async () => {
    if (process.platform === 'win32') return;
    r = await boundRig();
    expect(fs.statSync(path.join(r.paths.buddyDir, 'state.json')).mode & 0o777).toBe(0o600);
    expect(fs.statSync(path.join(r.paths.buddyDir, 'data-key.bin')).mode & 0o777).toBe(0o600);
    expect(fs.statSync(r.paths.buddyDir).mode & 0o777).toBe(0o700);
  });

  it('L-03 setup walks every automatic step and stops where the user is needed; run again it picks up there', async () => {
    r = await boundRig({ os: { netguard: false, luluReady: false } });
    const out = (r as any).bound;
    expect(out.lines.join('\n')).toContain('下一步：先装 LuLu 4');
    expect(out.steps.find((s: any) => s.id === 'rules').done).toBe(true);
    expect(out.steps.find((s: any) => s.id === 'netguard').done).toBe(false);
    // the override is in Clash Party, the running core reloaded, Claude Code goes through the port
    expect(r.clash('override', 'claudebuddy.yaml')).toContain(`server: ${RESIDENTIAL}`);
    expect(r.clash('override.yaml')).toContain('id: claudebuddy');
    expect(r.clash('work', 'config.yaml')).toContain('- DOMAIN-SUFFIX,claude.ai,Claude');
    expect(r.world.state.reloads).toBeGreaterThan(0);
    expect(JSON.parse(fs.readFileSync(path.join(r.paths.home, '.claude', 'settings.json'), 'utf8')).env.HTTPS_PROXY).toBe('http://127.0.0.1:7890');
    // the user installs LuLu; the same command goes on from there
    r.setOs({ luluReady: true });
    const again = await r.engine.setup();
    expect(again.ok).toBe(true);
    expect(again.steps.every(s => s.done)).toBe(true);
    expect(r.actions()).toContain('admin netguard install accepted');
    expect(r.actions()).toContain('install guard guard-daemon.js');
    expect(r.store.load().setupDoneAt).not.toBeNull();
    expect((await r.engine.status()).configured).toBe(true);
  });

  it('L-03 a step the user refused is retried on the next run', async () => {
    r = await boundRig({ os: { zone: 'Asia/Shanghai', adminAccepts: false } });
    const out = (r as any).bound;
    expect(out.ok).toBe(false);
    expect(out.reason).toContain('时区没改成');
    r.setOs({ adminAccepts: true });
    const again = await r.engine.setup();
    expect(again.steps.find(s => s.id === 'tz')!.done).toBe(true);
  });

  it('L-04 own fixed IP: typed in a hidden box; a bad line is refused; a gateway gets its exit locked', async () => {
    r = await rig({ os: { prompts: ['nope'] } });
    expect((await r.engine.setup({ bind: 'own' })).reason).toContain('格式不对');
    r.setOs({ prompts: [`gw.example.com:1080:me:secret-own`] });
    const out = await r.engine.setup({ bind: 'own' });
    expect(out.lines.join('\n')).toContain('已锁定');
    const s = r.store.load();
    expect(s).toMatchObject({ source: 'own', lockedIp: RESIDENTIAL });
    expect(r.actions().find(a => a.startsWith('prompt'))).toBe('prompt hidden 你自己的固定 IP：host:port:用户名:密码');
    expect(fs.readFileSync(path.join(r.paths.buddyDir, 'state.json'), 'utf8')).not.toContain('secret-own');
    r.setOs({ prompts: [null] });
    expect((await r.engine.setup({ bind: 'own' })).reason).toBe('没有输入。');
  });

  it('L-04 wrong token, cancelled boxes and older orders (member account, guest)', async () => {
    r = await rig({ os: { prompts: ['DJ0001-01', 'wrong'] } });
    expect((await r.engine.setup({ bind: 'token' })).reason).toContain('API 令牌不对');
    r.setOs({ prompts: [null] });
    expect((await r.engine.setup({ bind: 'token' })).reason).toBe('没有输入订单号。');
    r.setOs({ prompts: ['DJ0001-01', null] });
    expect((await r.engine.setup({ bind: 'token' })).reason).toContain('没有输入令牌');
    r.setOs({ prompts: ['DJ0001', null] });
    expect((await r.engine.setup({ bind: 'account' })).reason).toBe('没有输入邮箱。');
    r.setOs({ prompts: ['DJ0001', 'a@b.com', 'bad'] });
    expect((await r.engine.setup({ bind: 'account' })).reason).toContain('商城登录失败');
    r.setOs({ prompts: ['DJ0001', 'a@b.com', 'account-pw'] });
    expect((await r.engine.setup({ bind: 'account' })).lines.join('\n')).toContain(`已绑定订单 DJ0001：${RESIDENTIAL}`);
    r.setOs({ prompts: ['DJ0001', 'a@b.com', 'order-pw'] });
    await r.engine.setup({ bind: 'guest' });
    expect(r.store.load().source).toBe('guest');
  });

  it('L-04 an expired order is refused before anything changes', async () => {
    r = await rig({ os: { prompts: ['DJ0001-01', TOKEN] }, world: { order: { status: 'expired', proxies: [] } } });
    expect((await r.engine.setup({ bind: 'token' })).reason).toContain('已经过期');
    expect(r.store.load().lockedIp).toBeNull();
  });

  it('L-04 subscription import: typed in a hidden box, handed to Clash Party by its URL scheme, never stored', async () => {
    r = await rig({ os: { prompts: ['https://sub.example.com/x?token=SECRET'] } });
    const profile = path.join(r.paths.clashData, 'profile.yaml');
    const done = r.engine.setup({ importSub: true });
    setTimeout(() => fs.writeFileSync(profile, 'current: sub2\nitems:\n  - id: sub2\n'), 50);
    const out = await done;
    expect(out.lines[0]).toContain('订阅已导入');
    expect(r.opened[0]).toMatch(/^clash:\/\/install-config\?url=https%3A%2F%2Fsub\.example\.com/);
    const stateFile = path.join(r.paths.buddyDir, 'state.json');
    expect(fs.existsSync(stateFile) ? fs.readFileSync(stateFile, 'utf8') : '').not.toContain('SECRET');
    r.setOs({ prompts: ['http://plain'] });
    expect((await r.engine.setup({ importSub: true })).reason).toContain('https');
    r.setOs({ prompts: [null] });
    expect((await r.engine.setup({ importSub: true })).reason).toContain('没有输入');
  });

  it('F-02 restarting Clash Party (asked first) turns on the system proxy and turns off 自动设置系统 DNS, with Claude closed', async () => {
    r = await rig({ os: { processes: [{ pid: 77, command: '/Applications/Claude.app/Contents/MacOS/Claude' }] } });
    fs.writeFileSync(path.join(r.paths.clashData, 'config.yaml'), 'sysProxy:\n  enable: false\nautoSetDNS: true\noriginDNS: 223.5.5.5\n');
    const out = await r.engine.setup({ restartClash: true });
    expect(out.lines[0]).toContain('已打开系统代理');
    const cfg = r.clash('config.yaml');
    expect(cfg).toContain('enable: true');
    expect(cfg).toContain('autoSetDNS: false');
    expect(cfg).not.toContain('originDNS');
    const a = r.actions();
    expect(a.indexOf('kill 77')).toBeLessThan(a.indexOf('quit clash'));
    expect(a).toContain('open clash');
    expect(r.store.guard().hold).toBeNull();
    r.setOs({ clashStuck: true });
    expect((await r.engine.setup({ restartClash: true })).reason).toContain('没有退出');
  });
});

describe('engine: checks', () => {
  it('T-02 the 15 checks on a set-up computer all pass; purity and latency are kept for the protect page', async () => {
    r = await boundRig();
    const out = await r.engine.check();
    expect(out.rows).toHaveLength(15);
    expect(out.rows.filter(x => x.status === 'bad')).toEqual([]);
    expect(out.rows.find(x => x.id === 'cloudflare')!.value).toBe(`${RESIDENTIAL} · 与锁定 IP 一致`);
    expect(out.page).toMatchObject({ ip: RESIDENTIAL, purity: 92, place: '美国 · 洛杉矶 · 住宅', shopOrder: true, view: { word: 'LOCKED' } });
    expect(out.page.latencyMs).toBeGreaterThanOrEqual(0);
    expect(out.page.daysLeft).not.toBeNull();
    expect(r.engine.checkTable(out.rows)).toContain('结论：全部通过');
  });

  it('T-03 a switched Claude group shows as a wrong exit, and 一键修复 switches it back (F-01)', async () => {
    r = await boundRig();
    r.world.state.group.now = 'US-01';
    let out = await r.engine.check();
    expect(out.rows.find(x => x.id === 'cloudflare')).toMatchObject({ status: 'bad', value: `${OTHER}（应为 ${RESIDENTIAL}）` });
    expect(out.page.view).toMatchObject({ word: 'BLOCKED', title: '已拦截', fix: { kind: 'node' } });
    expect(r.engine.checkTable(out.rows)).toContain('项异常');
    const fixed = await r.engine.fix('node');
    expect(fixed.ok).toBe(true);
    out = await r.engine.check();
    expect(out.page.view, JSON.stringify(out.rows.filter(x => x.status !== 'ok' && x.status !== 'info'))).toMatchObject({ word: 'LOCKED' });
  });

  it('G-06 each exit seen is recorded; a line whose IP changed shows 30 天换了 N 个 IP (P-04)', async () => {
    r = await boundRig();
    const now = Date.now();
    r.store.saveHistory([{ ip: '1.1.1.1', first: now - 5e8, last: now - 4e8 }, { ip: '2.2.2.2', first: now - 3e8, last: now - 2e8 }]);
    const out = await r.engine.check();
    expect(r.store.history().map(h => h.ip)).toContain(RESIDENTIAL);
    expect(out.page).toMatchObject({ ip30: 3, lockedSince: null, nudge: 'rotating', view: { line: '30 天换了 3 个 IP' } });
    r.engine.nudgeClose();
    expect((await r.engine.protectPage()).nudge).toBeNull();
  });

  it('P-05 a datacenter IP suggests a residential one; a fresh member order suggests auto-renew', async () => {
    r = await boundRig({ world: { purity: { type: 'datacenter', score: 30, flags: [], locations: [{ country: 'US', region: 'Texas', city: 'Dallas' }] } } });
    expect((await r.engine.check()).page.nudge).toBe('datacenter');
    r.world.state.purity.type = 'residential';
    expect((await r.engine.check()).page.nudge).toBe('autorenew');
  });

  it('T-01 purity of the locked IP and of any other IP', async () => {
    r = await boundRig();
    const mine = await r.engine.purity();
    expect(mine).toMatchObject({ ok: true, ip: RESIDENTIAL, purity: 92, word: '极度纯净' });
    expect(mine.rows.map(x => x.label)).toEqual(['IP', '所在地', '类型', '原生', '运营商', '代理标记', '风险分']);
    expect(await r.engine.purity('nope')).toMatchObject({ ok: false, reason: 'IP 格式不对' });
    r.world.state.purity = { type: 'datacenter', score: 66, broadcast: true, flags: ['vpn'], locations: [] };
    const other = await r.engine.purity('192.0.2.22');
    expect(other).toMatchObject({ ok: true, purity: 34, word: '不纯净' });
    expect(other.rows.find(x => x.label === '类型')!.status).toBe('bad');
  });

  it('T-02 Clash Party not running: the exits are not probed at all (no direct request to Claude)', async () => {
    r = await boundRig();
    r.setOs({ clashRunning: false });
    r.world.state.hits.length = 0;
    const out = await r.engine.check();
    expect(out.page.view).toMatchObject({ title: '未保护', fix: { kind: 'clash' } });
    expect(r.world.state.hits.filter((h: string) => /trace|ipify/.test(h))).toEqual([]);
  });
});

describe('engine: fixes', () => {
  it('F-01 fixes: open Clash Party, time zone (password box), DNS, firewall rules', async () => {
    r = await boundRig({ os: { netguard: false } });
    r.setOs({ clashRunning: false });
    expect((await r.engine.fix('clash')).ok).toBe(true);
    expect(r.osState().clashRunning).toBe(true);
    r.setOs({ zone: 'Asia/Shanghai' });
    expect((await r.engine.fix('tz')).ok).toBe(true);
    expect(r.osState().zone).toBe('America/Los_Angeles');
    expect((await r.engine.fix('dns')).ok).toBe(true);
    r.setOs({ netguard: false });
    expect((await r.engine.fix('netguard')).ok).toBe(true);
    r.setOs({ luluReady: false });
    expect((await r.engine.fix('netguard')).reason).toContain('LuLu');
    r.setOs({ clashInstalled: false });
    expect((await r.engine.fix('clash')).reason).toBe('Clash Party 没装。');
  });

  it('F-02 a Clash change closes Claude first and holds every Claude start until it is checked', async () => {
    r = await boundRig();
    r.setOs({ processes: [{ pid: 9, command: '/Applications/Claude.app/Contents/MacOS/Claude' }] });
    r.world.state.group.now = 'US-01';
    const fixing = r.engine.fix('node');
    const out = await fixing;
    expect(out.ok).toBe(true);
    expect(r.actions()).toContain('kill 9');
    expect(r.store.kills()[0].reason).toBe('修改 Clash 配置 · 先关 Claude');
    expect(r.notes).toContain('已暂停 Claude｜正在修改 Clash 配置');
    expect(r.store.guard().hold).toBeNull();
  });

  it('F-02 rules missing from the running core are rewritten and hot-reloaded, never by restarting Clash Party', async () => {
    r = await boundRig();
    r.world.state.hasGroup = false;
    const out = await r.engine.fix('node');
    expect(out.ok).toBe(true);
    expect(r.actions()).not.toContain('quit clash');
    expect(r.world.state.hits).toContain('clash PUT /configs');
  });

  it('F-01 when the locked IP cannot be reached, the fix says so plainly', async () => {
    r = await boundRig();
    r.world.state.down = true;
    expect((await r.engine.fix('node')).ok).toBe(false);
    r.world.state.down = false;
    r.world.state.rulesLoaded = false;
    r.world.state.hasGroup = true;
    r.world.state.group = { now: 'Claude-住宅', all: ['Claude-住宅', 'REJECT'] };
    const out = await r.engine.fix('node');
    expect(out.reason).toContain(`出口是 ${OTHER}`);
  });
});

describe('engine: sync, renew, restore', () => {
  it('L-01 sync after a renewal with a new IP rewrites Clash Party; unchanged leaves it alone', async () => {
    r = await boundRig();
    const reloads = r.world.state.reloads;
    expect((await r.engine.sync()).lines.join('\n')).toContain('Clash Party 没改');
    expect(r.world.state.reloads).toBe(reloads);
    r.world.state.order.proxies[0].ip = '203.0.113.99';
    r.world.state.residentialIp = '203.0.113.99';
    const out = await r.engine.sync();
    expect(out.ok).toBe(true);
    expect(r.store.load().lockedIp).toBe('203.0.113.99');
    expect(r.clash('override', 'claudebuddy.yaml')).toContain('server: 203.0.113.99');
    expect(r.engine.renewUrl()).toBe('https://shop.humanslive.ai/me/wallet');
  });

  it('R-01 一键还原 removes what ClaudeBuddy added and keeps Claude, Clash Party and the user subscription', async () => {
    r = await boundRig();
    await r.engine.setup();
    const codex = path.join(r.paths.home, '.codex', 'skills', 'claudebuddy');
    fs.mkdirSync(path.dirname(codex), { recursive: true });
    fs.mkdirSync(r.rt.skillDir, { recursive: true });
    fs.symlinkSync(r.rt.skillDir, codex);
    const plan = await r.engine.restorePlan();
    expect(plan).toEqual(expect.arrayContaining(['Clash Party 里 ClaudeBuddy 加的规则和代理组', '后台守卫', '防直连规则（要输入电脑密码）', 'Claude Code 的代理设置', 'AI 里的 ClaudeBuddy skill']));
    const out = await r.engine.restore();
    expect(out.lines.at(-1)).toBe('Claude 和 Clash Party 都保留着。');
    expect(r.clash('override.yaml')).not.toContain('claudebuddy');
    expect(fs.existsSync(path.join(r.paths.clashData, 'override', 'claudebuddy.yaml'))).toBe(false);
    expect(r.clash('work', 'config.yaml')).not.toContain('Claude-住宅');
    expect(r.clash('profile.yaml')).toContain('current: sub1');
    expect(fs.existsSync(codex)).toBe(false);
    expect(r.osState()).toMatchObject({ guard: false, netguard: false, clashInstalled: true });
    expect(JSON.parse(fs.readFileSync(path.join(r.paths.home, '.claude', 'settings.json'), 'utf8')).env).toBeUndefined();
    expect(await r.engine.restorePlan()).toEqual([]);
  });
});

describe('engine: the guard', () => {
  it('G-02 every 30 s: a different exit closes Claude, keeps it closed, notifies and records it', async () => {
    r = await boundRig();
    r.setOs({ processes: [{ pid: 5, command: '/Applications/Claude.app/Contents/MacOS/Claude' }] });
    r.world.state.group.now = 'US-01';
    await r.engine.guardTick();
    expect(r.actions()).toContain('kill 5');
    expect(r.store.guard().blocked).toBe(`出口 IP 漂移 · ${OTHER}`);
    expect(r.notes).toContain(`已拦截 Claude｜出口 IP 漂移 · ${OTHER}`);
    expect(r.engine.kills()[0].reason).toBe(`出口 IP 漂移 · ${OTHER}`);
    expect((await r.engine.protectPage()).view.word).toBe('BLOCKED');
    // a Claude that starts now is closed too
    r.setOs({ processes: [{ pid: 6, command: '/Users/u/.local/bin/claude' }] });
    expect(await r.engine.guardLaunch([6])).toBe(false);
    expect(r.actions()).toContain('kill 6');
    expect(r.actions()).not.toContain('pause 6');
    expect(r.store.kills()[0].reason).toBe(`阻止启动 · 出口 IP 漂移 · ${OTHER}`);
    // back on the locked IP: the next check lets Claude run again
    r.world.state.group.now = 'Claude-住宅';
    await r.engine.guardTick();
    expect(r.store.guard().blocked).toBeNull();
    expect(await r.engine.guardLaunch([7])).toBe(true);
    expect(r.actions()).toEqual(expect.arrayContaining(['pause 7', 'resume 7']));
  });

  it('G-03 no exit at the 30-second check leaves Claude alone; at start it keeps Claude closed', async () => {
    r = await boundRig();
    r.setOs({ processes: [{ pid: 5, command: '/Applications/Claude.app/Contents/MacOS/Claude' }] });
    r.world.state.down = true;
    await r.engine.guardTick();
    expect(r.actions()).not.toContain('kill 5');
    expect(await r.engine.guardLaunch([5])).toBe(false);
    expect(r.store.kills()[0].reason).toBe('阻止启动 · 查不到出口 IP');
    expect(r.notes.at(-1)).toBe('已阻止 Claude 启动｜查不到出口 IP');
  });

  it('G-04 with 时区检查 on, a wrong system time zone keeps Claude from starting; off, it does not', async () => {
    r = await boundRig({ os: { zone: 'America/Los_Angeles' } });
    r.setOs({ zone: 'Asia/Shanghai' });
    expect(await r.engine.guardLaunch([3])).toBe(false);
    expect(r.store.kills()[0].reason).toBe('阻止启动 · 时区不对');
    r.engine.setTzGate(false);
    expect(await r.engine.guardLaunch([4])).toBe(true);
  });

  it('G-05 the purity is checked once at each start and a bad IP is reported', async () => {
    r = await boundRig();
    r.world.state.purity = { type: 'datacenter', score: 70, flags: [], locations: [] };
    const hits = () => r!.world.state.hits.filter((h: string) => h.includes('ip-check')).length;
    const before = hits();
    expect(await r.engine.guardLaunch([8])).toBe(true);
    await new Promise(res => setTimeout(res, 100));
    expect(hits()).toBe(before + 1);
    expect(r.notes.at(-1)).toContain('IP 纯净度不达标');
  });

  it('F-02 while a Clash change holds Claude closed, a start is closed without a check', async () => {
    r = await boundRig();
    r.store.updateGuard(g => { g.hold = { reason: '修改 Clash 配置 · 先关 Claude', at: Date.now() }; });
    expect(await r.engine.guardLaunch([12])).toBe(false);
    expect(r.actions()).not.toContain('pause 12');
  });
});

describe('engine: ip history', () => {
  it('G-06 an exit is counted when it is the locked IP or Claude runs on it', async () => {
    r = await boundRig();
    r.world.state.group.now = 'US-01';
    await r.engine.check();
    expect(r.store.history().map(h => h.ip)).not.toContain(OTHER);
    r.setOs({ processes: [{ pid: 2, command: '/Applications/Claude.app/Contents/MacOS/Claude' }] });
    await r.engine.check();
    expect(r.store.history().map(h => h.ip)).toContain(OTHER);
  });
});

describe('engine: restore keeps what was there before', () => {
  it('R-01 firewall rules and a Claude Code proxy the user already had are left in place by 一键还原', async () => {
    r = await rig({ os: { netguard: true, prompts: ['DJ0001-01', 'tok_fake_0123456789'] } });
    const settings = path.join(r.paths.home, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(settings), { recursive: true });
    fs.writeFileSync(settings, JSON.stringify({ env: { HTTPS_PROXY: 'http://127.0.0.1:7890', HTTP_PROXY: 'http://127.0.0.1:7890', NO_PROXY: 'localhost' } }));
    await r.engine.setup({ bind: 'token' });
    expect(r.actions()).not.toContain('admin netguard install accepted');
    const plan = await r.engine.restorePlan();
    expect(plan).not.toContain('防直连规则（要输入电脑密码）');
    expect(plan).not.toContain('Claude Code 的代理设置');
    await r.engine.restore();
    expect(r.osState().netguard).toBe(true);
    expect(JSON.parse(fs.readFileSync(settings, 'utf8')).env.HTTPS_PROXY).toBe('http://127.0.0.1:7890');
  });
});

describe('engine: the fake Claude App', () => {
  const curl = (rr: Rig) => fs.writeFileSync(path.join(rr.root, 'system-curl'), 'curl-binary');
  const fakeDir = (rr: Rig) => path.join(rr.paths.buddyDir, 'fake-claude');

  it('L-06 start copies the system curl as claude, starts it through the Clash port; status reads its log; stop closes it', async () => {
    r = await rig();
    expect((await r.engine.fakeClaude('start')).reason).toContain('找不到系统自带的 curl');
    curl(r);
    const started = await r.engine.fakeClaude('start');
    expect(started.ok).toBe(true);
    expect(fs.readFileSync(path.join(fakeDir(r), 'claude'), 'utf8')).toBe('curl-binary');
    expect(r.actions()).toContain('start claude --proxy http://127.0.0.1:7890');
    const pid = r.osState().processes[0].pid;
    expect(r.osState().processes[0].command).toBe(path.join(fakeDir(r), 'claude'));
    expect((await r.engine.fakeClaude('start')).lines[0]).toBe('fake Claude App 已经在运行。');
    expect((await r.engine.fakeClaude('status')).lines[1]).toBe('还没有请求记录');
    fs.writeFileSync(path.join(fakeDir(r), 'trace.log'), `ip=${RESIDENTIAL}\n--- http 200\n`);
    const status = await r.engine.fakeClaude('status');
    expect(status.ok).toBe(true);
    expect(status.lines.join('\n')).toContain(`pid ${pid}，走 Clash 端口 7890`);
    expect(status.lines.join('\n')).toContain(`最近一次：出口 ${RESIDENTIAL}`);
    fs.writeFileSync(path.join(fakeDir(r), 'trace.log'), 'curl: (28) timed out\n--- http 000\n');
    expect((await r.engine.fakeClaude('status')).lines[1]).toContain('失败（curl: (28) timed out）');
    expect((await r.engine.fakeClaude('stop')).lines[0]).toBe(`已关掉 fake Claude App（pid ${pid}）。`);
    expect(r.actions()).toContain(`kill ${pid}`);
    const after = await r.engine.fakeClaude('status');
    expect(after.ok).toBe(false);
    expect(after.lines[0]).toBe('fake Claude App 没在运行');
    expect((await r.engine.fakeClaude('stop')).lines[0]).toBe('fake Claude App 本来就没在运行。');
  });

  it('L-06 --direct only once the netguard rules hold it in; a start that fails says so', async () => {
    r = await rig({ os: { netguard: false } });
    curl(r);
    expect((await r.engine.fakeClaude('start', { direct: true })).reason).toContain('Mac 上的防直连');
    expect(r.actions().filter(a => a.startsWith('start'))).toEqual([]);
    r.setOs({ netguard: true });
    expect((await r.engine.fakeClaude('start', { direct: true })).ok).toBe(true);
    expect(r.actions()).toContain('start claude --noproxy *');
    expect((await r.engine.fakeClaude('status')).lines[0]).toContain('直接连，靠 TUN 和防直连');
    await r.engine.fakeClaude('stop');
    r.setOs({ detachFails: true });
    expect((await r.engine.fakeClaude('start')).reason).toBe('fake Claude App 没有启动起来');
    fs.writeFileSync(path.join(fakeDir(r), 'pid.json'), '{broken');
    expect((await r.engine.fakeClaude('status')).ok).toBe(false);
  });

  it('L-06 the guard closes it like Claude when the exit drifts', async () => {
    r = await boundRig();
    curl(r);
    await r.engine.fakeClaude('start');
    const pid = r.osState().processes[0].pid;
    r.world.state.group.now = 'US-01';
    await r.engine.guardTick();
    expect(r.actions()).toContain(`kill ${pid}`);
    expect((await r.engine.fakeClaude('status')).ok).toBe(false);
  });

  it('R-01 restore closes the fake Claude App and deletes its folder', async () => {
    r = await rig();
    curl(r);
    await r.engine.fakeClaude('start');
    const out = await r.engine.restore();
    expect(out.lines).toContain('已关掉并删掉 fake Claude App。');
    expect(fs.existsSync(fakeDir(r))).toBe(false);
    expect(r.osState().processes ?? []).toEqual([]);
    expect((await r.engine.restore()).lines).not.toContain('已关掉并删掉 fake Claude App。');
  });
});

