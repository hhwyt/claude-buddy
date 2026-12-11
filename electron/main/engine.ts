// The one place that does things (L-01: the App, `claude-buddy` and the background guard all call this): gather the facts and
// run the 15 checks, first-time setup, one-click fixes, sync after a renewal, 一键还原, and the guard's decisions.
// Electron-free; every outside effect goes through deps, so integration tests run it against fake servers, a fake
// controller and a temp home.
import * as path from 'node:path';
import { evaluate, protectView, badCount, type Facts } from '../core/checks';
import {
  FIRST_HOP, GROUP, hasOverride, mergeIntoWork, mixedPort, nestedScalar, OVERRIDE_ID, overrideYaml, PROXY_NAME,
  registerOverride, removeOverrides, RETIRED_OVERRIDES, setNestedScalar, setTopScalar, currentProfile, topScalar,
} from '../core/clash';
import { hasProxy, withProxy, withoutProxy } from '../core/claude-code';
import { clockSkew, guardExit, parseEcho, parseTrace, type Trace } from '../core/egress';
import { cityName, zoneFor } from '../core/geo';
import { FAKE_DIR, FAKE_TRACE_URL, fakeArgs, fakeExeName, lastTrace } from '../core/fake-claude';
import { addKill, killTime, launchVerdict, tickVerdict } from '../core/guard';
import { distinctIps, lockedSince, recordIp } from '../core/ip-history';
import { aiFixPrompt } from '../core/prompts';
import { parsePurity, purityWord, type Purity } from '../core/purity';
import { daysLeft, isIpv4, parseOwnProxy } from '../core/residential';
import { hide } from '../core/redact';
import { restorePlan, type RestoreFacts } from '../core/restore';
import { firstOpen, setupSteps, type SetupFacts, type Step } from '../core/setup';
import { STATUS_MARK, table } from '../core/table';
import type { CheckRow, FixKind, ProxyLine } from '../core/types';
import type { GuardLaunch, Platform } from '../platform/types';
import type { ClashControl } from './clash-control';
import type { HttpAnswer, GetOptions } from './http';
import { createHumansLive, OrderError, type OrderLogin } from './humanslive';
import type { ChecksView, KillView, ProtectPageView, PurityView } from './ipc-contract';
import type { BuddyState, Store } from './store';

export interface Endpoints {
  trace: string; ipify: string; direct: string; ipCheck: string; ipApi: string; shopApi: string;
  /** false only in tests: the fake trace / ipify answer directly instead of through Clash's port */
  viaProxy: boolean;
}

export const REAL_ENDPOINTS: Endpoints = {
  trace: 'https://claude.ai/cdn-cgi/trace', ipify: 'https://api.ipify.org', direct: 'https://4.ipw.cn',
  ipCheck: 'https://humanslive.ai/api/ip-check', ipApi: 'https://humanslive.ai/api/ip', shopApi: 'https://shop.humanslive.ai/api/v1',
  viaProxy: true,
};

export interface EngineDeps {
  platform: Platform;
  store: Store;
  clash: ClashControl;
  http(url: string, opts?: GetOptions): Promise<HttpAnswer>;
  stun(): Promise<string[] | null>;
  endpoints: Endpoints;
  now(): number;
  sleep(ms: number): Promise<void>;
  langs(): { browser: string[]; system: string };
  notify(title: string, body: string): void;
  openUrl(url: string): Promise<void>;
  /** The skill folder (~/.claudebuddy/skill) AIs link to */
  skillDir: string;
  guardLaunch: GuardLaunch;
  log(line: string): void;
}

export interface Result { ok: boolean; lines: string[]; reason?: string }

const done = (lines: string[]): Result => ({ ok: true, lines });
const failed = (reason: string, lines: string[] = []): Result => ({ ok: false, reason, lines: [...lines, reason] });

export function createEngine(d: EngineDeps) {
  const p = d.platform;
  const { store } = d;
  const hl = createHumansLive(d.http, { ipApi: d.endpoints.ipApi, shopApi: d.endpoints.shopApi });
  const clashFile = (...parts: string[]) => path.join(p.clashData, ...parts);
  const read = (file: string) => p.fs.readText(file);
  const workFile = clashFile('work', 'config.yaml');
  const port = () => mixedPort(read(workFile) ?? read(clashFile('mihomo.yaml')));
  const via = async (): Promise<GetOptions> => (d.endpoints.viaProxy ? { proxyPort: port() } : {});
  const log = (line: string) => d.log(hide(line));

  const proxyOf = (s: BuddyState): ProxyLine | null => {
    if (!s.proxy) return null;
    const password = store.open(s.proxy.passwordSealed);
    return password === null ? null : { server: s.proxy.server, port: s.proxy.port, protocol: s.proxy.protocol, username: s.proxy.username, password };
  };

  // ---------- probes ----------

  async function probeTrace(timeoutMs = 10_000): Promise<{ trace: Trace | null; ms: number | null; at: number }> {
    if (!(await p.clashRunning())) return { trace: null, ms: null, at: d.now() };
    const a = await d.http(d.endpoints.trace, { ...(await via()), timeoutMs });
    return { trace: a.ok ? parseTrace(a.text) : null, ms: a.ok ? a.ms : null, at: d.now() };
  }
  async function probeIpify(timeoutMs = 10_000): Promise<string | null> {
    if (!(await p.clashRunning())) return null;
    const a = await d.http(d.endpoints.ipify, { ...(await via()), timeoutMs });
    return a.ok ? parseEcho(a.text) : null;
  }
  /** The exit the guard trusts: trace first, ipify when the trace did not answer (G-02) */
  async function guardExitNow(timeoutMs = 8000): Promise<string | null> {
    const { trace } = await probeTrace(timeoutMs);
    return guardExit(trace, trace ? null : await probeIpify(timeoutMs));
  }
  /** Right after a reload the first hop may still be picking a node: give it up to 30 s */
  async function exitPatiently(): Promise<string | null> {
    for (let i = 0; i < 7; i++) {
      const ip = await guardExitNow();
      if (ip) return ip;
      await d.sleep(5000);
    }
    return null;
  }
  async function purityOf(ip: string): Promise<Purity | null> {
    const a = await d.http(`${d.endpoints.ipCheck}?ip=${encodeURIComponent(ip)}`, { timeoutMs: 20_000 });
    return a.ok ? parsePurity(a.text) : null;
  }
  /** G-06: an exit counts as used by Claude when it is the locked IP or Claude is running on it right now */
  const remember = async (ip: string | null) => {
    if (!ip) return;
    if (ip !== store.load().lockedIp && !(await p.claudeProcesses()).length) return;
    store.saveHistory(recordIp(store.history(), ip, d.now()));
  };

  // ---------- facts and checks ----------

  async function facts(onProgress?: (doneCount: number, total: number) => void): Promise<{ facts: Facts; latencyMs: number | null }> {
    const s = store.load();
    const running = await p.clashRunning();
    let finished = 0;
    const TOTAL = 7;
    const tick = <T>(x: Promise<T>) => x.finally(() => onProgress?.(++finished, TOTAL));
    const work = read(workFile);
    const [direct, traced, ipify, group, mode, dns, webrtc] = await Promise.all([
      tick(d.http(d.endpoints.direct, { timeoutMs: 8000 }).then(a => (a.ok ? parseEcho(a.text) : null))),
      tick(probeTrace()),
      tick(probeIpify()),
      tick(running ? d.clash.group() : Promise.resolve(null)),
      tick(running ? d.clash.mode() : Promise.resolve(null)),
      tick(p.systemDns().catch(() => [] as string[])),
      tick(running ? d.stun() : Promise.resolve(null)),
    ]);
    await remember(traced.trace?.ip ?? ipify);
    const langs = d.langs();
    const zone = p.systemZone();
    return {
      latencyMs: traced.ms,
      facts: {
        lockedIp: s.lockedIp, lockedZone: s.lockedZone, direct,
        cloudflare: traced.trace?.ip ?? null, claude: ipify,
        clash: {
          installed: p.clashInstalled(), running, mode: mode ?? topScalar(work, 'mode'),
          tun: nestedScalar(work, 'tun', 'enable') === 'true',
          sysProxy: nestedScalar(read(clashFile('config.yaml')), 'sysProxy', 'enable') === 'true',
        },
        group, systemZone: zone, browserZone: zone, ip30: distinctIps(store.history(), d.now()),
        webrtc, systemDns: dns, dnsMode: nestedScalar(work, 'dns', 'enhanced-mode'),
        clockSkew: clockSkew(traced.trace, traced.at, traced.ms ?? 0),
        browserLangs: langs.browser, systemLang: langs.system,
        claudeai: { ok: !!traced.trace, ms: traced.ms }, tzGate: s.tzGate, os: p.os,
      },
    };
  }

  const nudgeOf = (s: BuddyState, ip30: number): ProtectPageView['nudge'] => {
    const n: ProtectPageView['nudge'] = ip30 >= 2 ? 'rotating' : s.lockedType === 'datacenter' ? 'datacenter'
      : s.source === 'token' && s.autoRenew === false && s.boughtAt !== null && d.now() - s.boughtAt < 7 * 86_400_000 ? 'autorenew' : null;
    return n && s.nudgeClosed !== n ? n : null;
  };

  function page(s: BuddyState, netguard: boolean): ProtectPageView {
    const rows = s.lastCheck?.rows ?? [];
    const ip30 = s.lastCheck?.ip30 ?? distinctIps(store.history(), d.now());
    const days = s.source && s.source !== 'own' ? daysLeft(s.expiresOn, d.now()) : null;
    const guard = store.guard();
    const view = rows.length ? protectView(rows, { netguard, daysLeft: days, ip30, tzGate: s.tzGate, lockedZone: s.lockedZone })
      : { state: 'risk' as const, word: 'WARNING' as const, title: '正在核对', line: '', fix: null, rotating: false };
    // The guard holding Claude closed always wins over a check that is a few seconds old
    const blocked = guard.blocked && view.state !== 'off'
      ? { ...view, state: 'off' as const, word: 'BLOCKED' as const, title: '已拦截', line: 'Claude 的 IP 变了，已暂停 Claude' } : view;
    const place = [s.lockedCountry === 'US' ? '美国' : s.lockedCountry, cityName(s.lockedCity),
      s.lockedType === 'residential' ? '住宅' : s.lockedType === 'datacenter' ? '机房' : s.lockedType === 'business' ? '商业宽带' : null].filter(Boolean).join(' · ');
    return {
      view: blocked, ip: s.lockedIp, lockedSince: ip30 >= 2 ? null : lockedSince(store.history(), s.lockedIp),
      latencyMs: s.lastCheck?.latencyMs ?? null, purity: s.lastCheck?.purity ?? null, place, daysLeft: days,
      shopOrder: !!s.source && s.source !== 'own', ip30, nudge: nudgeOf(s, ip30), checkedAt: s.lastCheck?.at ?? null,
      rows: rows.map(({ aiHint: _hint, ...r }) => r),
    };
  }

  async function setupFacts(s: BuddyState, checkPassed: boolean): Promise<SetupFacts> {
    const running = await p.clashRunning();
    const cfg = read(clashFile('config.yaml'));
    const group = running ? await d.clash.group() : null;
    return {
      os: p.os, ipBound: !!s.proxy, clashInstalled: p.clashInstalled(), clashRunning: running,
      hasProfile: !!currentProfile(read(clashFile('profile.yaml'))),
      rulesInPlace: hasOverride(read(clashFile('override.yaml'))) && !!group && group.now === PROXY_NAME,
      sysProxy: nestedScalar(cfg, 'sysProxy', 'enable') === 'true',
      autoSetDns: topScalar(cfg, 'autoSetDNS') !== 'false',
      claudeCodeProxy: hasProxy(read(path.join(p.home, '.claude', 'settings.json')), port()),
      zoneOk: !s.lockedZone || zoneMatches(s),
      luluReady: await p.luluReady(), netguardOk: await p.netguardStatus(), guardInstalled: await p.guardInstalled(), checkPassed,
    };
  }
  const zoneMatches = (s: BuddyState) => launchVerdict({ lockedIp: 'x', exitIp: 'x', systemZone: p.systemZone(), lockedZone: s.lockedZone, tzGate: true, now: d.now() }).allow;

  /** T-02: run every check now, keep the result, and mark setup done when everything passed (S-03) */
  async function check(onProgress?: (doneCount: number, total: number) => void): Promise<ChecksView & { steps: Step[] }> {
    const { facts: f, latencyMs } = await facts(onProgress);
    const rows = evaluate(f, d.now());
    let s = store.load();
    const purity = s.lockedIp && f.cloudflare === s.lockedIp ? await purityOf(s.lockedIp) : null;
    s = store.update(x => {
      x.lastCheck = { at: d.now(), rows, latencyMs, purity: purity?.purity ?? x.lastCheck?.purity ?? null, ip30: f.ip30 };
      if (purity) x.lockedType = purity.type;
    });
    const netguard = await p.netguardStatus();
    const steps = setupSteps(await setupFacts(s, badCount(rows) === 0));
    if (!firstOpen(steps) && !s.setupDoneAt) s = store.update(x => { x.setupDoneAt = d.now(); });
    return { rows: rows.map(({ aiHint: _hint, ...r }) => r), page: page(s, netguard), steps };
  }

  // ---------- holding Claude closed while Clash changes (F-02) ----------

  async function hold<T>(reason: string, work: () => Promise<T>): Promise<T> {
    store.updateGuard(g => { g.hold = { reason, at: d.now() }; });
    try {
      const pids = (await p.claudeProcesses()).map(x => x.pid);
      if (pids.length) {
        await p.killProcesses(pids);
        store.saveKills(addKill(store.kills(), { at: d.now(), reason }));
        d.notify('已暂停 Claude', '正在修改 Clash 配置');
      }
      return await work();
    } finally {
      store.updateGuard(g => { g.hold = null; });
    }
  }

  // ---------- writing the rules ----------

  /** Override file + registration + the running config, hot-reloaded; then the group on the locked IP and the exit
   *  checked. Clash Party is never restarted here */
  async function applyRules(): Promise<Result> {
    const s = store.load();
    const proxy = proxyOf(s);
    if (!proxy) return failed('还没有锁定 IP：先运行 claude-buddy setup。');
    return hold('修改 Clash 配置 · 先关 Claude', async () => {
      p.fs.writeText(clashFile('override', `${OVERRIDE_ID}.yaml`), overrideYaml(proxy));
      let index = registerOverride(read(clashFile('override.yaml')), d.now());
      index = removeOverrides(index, RETIRED_OVERRIDES);
      p.fs.writeText(clashFile('override.yaml'), index);
      for (const old of RETIRED_OVERRIDES) p.fs.remove(clashFile('override', `${old}.yaml`));
      if (!(await p.clashRunning())) return done(['已写入 Clash Party 的覆写，Clash Party 打开后生效。']);
      const work = read(workFile);
      const merged = work ? mergeIntoWork(work, proxy) : null;
      if (!merged) return failed('Clash Party 的运行配置读不了，没改。打开 Clash Party 后再试。');
      p.fs.writeText(workFile, merged);
      if (!(await d.clash.reload(workFile))) return failed('Clash Party 没有响应重新加载，规则会在它下次启动时生效。');
      await d.clash.selectLocked();
      const exit = await exitPatiently();
      await remember(exit);
      log(`rules applied, exit ${exit ?? 'none'}`);
      if (!exit) return failed(`经 Clash 连不上锁定的 IP：确认「${FIRST_HOP}」里有能用的美国节点，IP 没过期。`);
      if (s.source === 'own' && exit !== s.lockedIp) {
        // An own line whose server is a gateway: the exit it gives is what gets locked
        store.update(x => { x.lockedIp = exit; });
        await locate(exit);
        return done([`已写入规则，出口 ${exit}（已锁定）。`]);
      }
      if (exit !== s.lockedIp) return failed(`出口是 ${exit}，不是锁定的 ${s.lockedIp}：可能有别的规则抢在前面。`);
      return done([`已写入规则，出口 ${exit}，和锁定 IP 一致。`]);
    });
  }

  /** Where the locked IP is (purity API): country, city, type and the time zone to match (G-04) */
  async function locate(ip: string): Promise<void> {
    const pur = await purityOf(ip);
    if (!pur) return;
    store.update(x => {
      x.lockedCountry = pur.country; x.lockedCity = pur.city; x.lockedType = pur.type;
      x.lockedZone = zoneFor(pur.country, pur.region) ?? x.lockedZone;
    });
  }

  // ---------- binding the IP (L-04, L-02) ----------

  async function saveOrder(login: OrderLogin, preferredIp: string | null): Promise<Result> {
    let r;
    try { r = await hl.fetch(login, preferredIp); } catch (e) { return failed(e instanceof OrderError ? e.message : '查订单没成功，稍后再试。'); }
    const { info } = r;
    if (!info.proxy) return failed('这个订单的住宅 IP 已经过期。续费或重新购买后再运行 claude-buddy sync。');
    const before = store.load();
    const changed = !before.proxy || before.proxy.server !== info.proxy.server || before.proxy.username !== info.proxy.username
      || store.open(before.proxy.passwordSealed) !== info.proxy.password || before.proxy.port !== info.proxy.port;
    store.update(x => {
      x.source = r.login.mode; x.orderNo = r.login.orderNo; x.email = r.login.email; x.secret = store.seal(r.login.secret);
      x.proxy = { server: info.proxy!.server, port: info.proxy!.port, protocol: info.proxy!.protocol, username: info.proxy!.username, passwordSealed: store.seal(info.proxy!.password) };
      x.lockedIp = info.proxy!.server; x.expiresOn = info.expiresOn; x.orderStatus = info.status; x.autoRenew = info.autoRenew;
      x.orderUrl = info.orderUrl; x.renewUrl = info.renewUrl; x.syncedAt = d.now();
      if (!before.lockedIp) x.boughtAt = d.now();
    });
    if (changed) await locate(info.proxy.server);
    log(`order ${r.login.orderNo} bound (${r.login.mode}), ip ${info.proxy.server}`);
    return { ok: true, lines: [`已绑定订单 ${r.login.orderNo}：${info.proxy.server}，到期 ${info.expiresOn ?? '未知'}。`], changed } as Result & { changed: boolean };
  }

  async function bindOrder(mode: 'token' | 'account' | 'guest'): Promise<Result> {
    const orderNo = await p.prompt('ClaudeBuddy', mode === 'token' ? '订单号（发货内容里「API 地址」末尾那一段，形如 DJ…-01）' : '订单号', false);
    if (!orderNo) return failed('没有输入订单号。');
    let email: string | null = null;
    if (mode !== 'token') {
      email = await p.prompt('ClaudeBuddy', mode === 'account' ? '商城账号邮箱' : '下单时填的邮箱', false);
      if (!email) return failed('没有输入邮箱。');
    }
    const secret = await p.prompt('ClaudeBuddy', mode === 'token' ? '发货内容里「API 令牌」那一行冒号后面的内容（输入不显示）' : mode === 'account' ? '商城登录密码（输入不显示）' : '订单密码（输入不显示）', true);
    if (!secret) return failed('没有输入令牌或密码。');
    return saveOrder({ mode, orderNo: orderNo.trim(), email: email?.trim() ?? null, secret: secret.trim() }, null);
  }

  async function bindOwn(): Promise<Result> {
    const line = await p.prompt('ClaudeBuddy', '你自己的固定 IP：host:port:用户名:密码（输入不显示）', true);
    if (!line) return failed('没有输入。');
    const proxy = parseOwnProxy(line);
    if (!proxy) return failed('格式不对：要写成 host:port:用户名:密码，比如 1.2.3.4:1080:user:pass。');
    store.update(x => {
      x.source = 'own'; x.orderNo = null; x.email = null; x.secret = null; x.expiresOn = null; x.orderStatus = null; x.autoRenew = null;
      x.proxy = { server: proxy.server, port: proxy.port, protocol: proxy.protocol, username: proxy.username, passwordSealed: store.seal(proxy.password) };
      x.lockedIp = isIpv4(proxy.server) ? proxy.server : null;
    });
    if (isIpv4(proxy.server)) await locate(proxy.server);
    return done([`已记下你的固定 IP（${proxy.server}:${proxy.port}）。`]);
  }

  // ---------- Clash Party's own settings (only while it is quit) ----------

  /** sysProxy on, 「自动设置系统 DNS」 off: Clash Party must be quit for this, so the caller asked the user first */
  async function restartClash(): Promise<Result> {
    return hold('修改 Clash 配置 · 先关 Claude', async () => {
      if (!(await p.quitClash())) return failed('Clash Party 没有退出，没改。');
      const file = clashFile('config.yaml');
      let cfg = read(file) ?? '';
      cfg = setNestedScalar(cfg, 'sysProxy', 'enable', 'true');
      cfg = setTopScalar(cfg, 'autoSetDNS', 'false');
      cfg = setTopScalar(cfg, 'originDNS', null);
      p.fs.writeText(file, cfg);
      await p.openClash();
      for (let i = 0; i < 40 && !(await d.clash.alive()); i++) await d.sleep(500);
      if (!(await d.clash.alive())) return failed('Clash Party 没有重新打开，请手动打开它。');
      await d.clash.selectLocked();
      return done(['已打开系统代理、关掉「自动设置系统 DNS」，Clash Party 已重新打开。']);
    });
  }

  async function importSubscription(): Promise<Result> {
    if (!p.clashInstalled()) return failed('Clash Party 没装。');
    const url = (await p.prompt('ClaudeBuddy', '你本人已有的 HTTPS 订阅链接（输入不显示，不会发给任何人）', true))?.trim() ?? '';
    if (!url) return failed('没有输入订阅链接。');
    if (url.length > 8192 || /\s/.test(url) || !/^https:\/\/[^/?#]+/i.test(url)) return failed('订阅链接必须是一行 https 地址，请从订阅服务后台重新复制。');
    const before = read(clashFile('profile.yaml')) ?? '';
    if (!(await p.clashRunning())) await p.openClash();
    // Handed to Clash Party in-process (a URL scheme), never on a command line
    await d.openUrl(`clash://install-config?url=${encodeURIComponent(url)}&name=${encodeURIComponent('我的订阅')}`);
    for (let i = 0; i < 90; i++) {
      const now = read(clashFile('profile.yaml')) ?? '';
      if (now !== before && currentProfile(now)) return done(['订阅已导入，Clash Party 正在用它。订阅链接没有写进 ClaudeBuddy。']);
      await d.sleep(1000);
    }
    return failed('Clash Party 没有导入这条订阅：链接可能过期，或者 Clash Party 不支持这种格式。');
  }

  // ---------- setup (L-03) ----------

  async function setup(opts: { bind?: 'token' | 'account' | 'guest' | 'own'; importSub?: boolean; restartClash?: boolean } = {}): Promise<Result & { steps: Step[] }> {
    const lines: string[] = [];
    if (opts.bind) { const r = opts.bind === 'own' ? await bindOwn() : await bindOrder(opts.bind); lines.push(...r.lines); if (!r.ok) return { ...r, lines, steps: await stepsNow() }; }
    if (opts.importSub) { const r = await importSubscription(); lines.push(...r.lines); if (!r.ok) return { ...r, lines, steps: await stepsNow() }; }
    if (opts.restartClash) { const r = await restartClash(); lines.push(...r.lines); if (!r.ok) return { ...r, lines, steps: await stepsNow() }; }
    // Each pass does the first open step if it is automatic, then looks again; it stops where the user is needed
    for (let guardRail = 0; guardRail < 12; guardRail++) {
      const steps = await stepsNow();
      const next = firstOpen(steps);
      if (!next) return { ok: true, lines: [...lines, '全部配好了。'], steps };
      if (next.next !== 'auto') return { ok: true, lines: [...lines, `下一步：${next.todo}`], steps };
      const r = await runStep(next.id);
      lines.push(...r.lines);
      if (!r.ok) return { ok: false, reason: r.reason, lines, steps: await stepsNow() };
    }
    return { ok: false, reason: '配置没有往下走，运行 claude-buddy status 看卡在哪一步。', lines, steps: await stepsNow() };
  }

  async function stepsNow(): Promise<Step[]> {
    const s = store.load();
    return setupSteps(await setupFacts(s, !!s.lastCheck && badCount(s.lastCheck.rows) === 0 && d.now() - s.lastCheck.at < 10 * 60_000));
  }

  async function runStep(id: Step['id']): Promise<Result> {
    switch (id) {
      case 'clash': {
        await p.openClash();
        for (let i = 0; i < 40 && !(await p.clashRunning()); i++) await d.sleep(500);
        return (await p.clashRunning()) ? done(['已打开 Clash Party。']) : failed('Clash Party 没有打开。');
      }
      case 'rules': return applyRules();
      case 'env': {
        const file = path.join(p.home, '.claude', 'settings.json');
        // Already pointing at the port (set up by the user or another tool): left alone, and not ours to remove later
        if (!hasProxy(read(file), port())) {
          const next = withProxy(read(file), port());
          if (!next) return failed('~/.claude/settings.json 不是有效的 JSON，没改。');
          p.fs.writeText(file, next);
          store.update(x => { x.ours.claudeCodePort = port(); });
        }
        if (!(await p.clashAutostart())) { await p.setClashAutostart(true); store.update(x => { x.ours.clashAutostart = true; }); }
        return done(['Claude Code 已设为走本机代理。']);
      }
      case 'tz': return fix('tz');
      case 'netguard': return fix('netguard');
      case 'guard': {
        await p.installGuard(d.guardLaunch);
        return done(['后台守卫已装好。']);
      }
      case 'check': {
        const r = await check();
        const bad = r.rows.filter(x => x.status === 'bad');
        return bad.length ? failed(`还有 ${bad.length} 项没通过：${bad.map(b => b.label).join('、')}。按 claude-buddy fix 修。`) : done(['检测全部通过。']);
      }
      default: return failed('这一步要用户来做。');
    }
  }

  // ---------- fixes (F-01, F-02) ----------

  async function fix(kind: FixKind): Promise<Result> {
    const s = store.load();
    switch (kind) {
      case 'clash': {
        if (!p.clashInstalled()) return failed('Clash Party 没装。');
        await p.openClash();
        for (let i = 0; i < 40 && !(await p.clashRunning()); i++) await d.sleep(500);
        return (await p.clashRunning()) ? done(['已打开 Clash Party。']) : failed('Clash Party 没有打开。');
      }
      case 'node': {
        const index = read(clashFile('override.yaml'));
        const group = await d.clash.group();
        if (!hasOverride(index) || !group || group.members.some(m => m !== PROXY_NAME && m !== 'REJECT')) return applyRules();
        return hold('修改 Clash 配置 · 先关 Claude', async () => {
          if (!(await d.clash.selectLocked())) return failed('Clash Party 没有响应。');
          const exit = await exitPatiently();
          await remember(exit);
          return exit === s.lockedIp ? done([`已切回住宅节点，出口 ${exit}。`]) : failed(exit ? `出口是 ${exit}，还不是锁定的 ${s.lockedIp}。` : '还是连不上锁定的 IP。');
        });
      }
      case 'dns': return restartClash();
      case 'tz': {
        if (!s.lockedZone) return failed('还不知道锁定 IP 在哪个时区。');
        return (await p.setZone(s.lockedZone)) ? done([`时区已改成 ${s.lockedZone}。`]) : failed('时区没改成（没有输入电脑密码）。');
      }
      case 'netguard': {
        if (!(await p.luluReady())) return failed(p.os === 'mac' ? '要先装好 LuLu 并允许它的网络扩展。' : '防火墙没开。');
        if (!((await p.netguardInstall()) && (await p.netguardStatus()))) return failed('防直连没装上（没有输入电脑密码，或防火墙规则没写进去）。');
        store.update(x => { x.ours.netguard = true; });
        return done(['防直连已打开。']);
      }
    }
  }

  // ---------- sync and renew ----------

  async function sync(): Promise<Result> {
    const s = store.load();
    if (s.source === 'own') {
      const r = await applyRules();
      if (!r.ok) return r;
      const exit = await guardExitNow();
      if (exit && exit !== s.lockedIp) { store.update(x => { x.lockedIp = exit; }); await locate(exit); return done([...r.lines, `已锁定新的出口 ${exit}。`]); }
      return r;
    }
    if (!s.source || !s.orderNo) return failed('还没有绑定订单：先运行 claude-buddy setup。');
    const secret = store.open(s.secret);
    if (!secret) return failed('保存的令牌读不了，重新运行 claude-buddy setup --order。');
    const r = await saveOrder({ mode: s.source, orderNo: s.orderNo, email: s.email, secret }, s.lockedIp) as Result & { changed?: boolean };
    if (!r.ok) return r;
    if (!r.changed) return done([...r.lines, 'IP 和账号没变，Clash Party 没改。']);
    const applied = await applyRules();
    return { ...applied, lines: [...r.lines, ...applied.lines] };
  }

  // ---------- the fake Claude App (L-06) ----------

  const fakeDir = path.join(p.buddyDir, FAKE_DIR);
  const fakeExe = path.join(fakeDir, fakeExeName(p.os));
  const fakeLog = path.join(fakeDir, 'trace.log');
  const fakePidFile = path.join(fakeDir, 'pid.json');

  /** The fake App started last, when it is still running */
  async function fakeRunning(): Promise<{ pid: number; direct: boolean } | null> {
    let saved: { pid: number; direct: boolean } | null = null;
    try { saved = JSON.parse(read(fakePidFile) ?? 'null'); } catch { /* not ours */ }
    if (!saved) return null;
    return (await p.claudeProcesses()).some(x => x.pid === saved!.pid) ? saved : null;
  }

  function fakeLines(running: { pid: number; direct: boolean } | null): string[] {
    const t = lastTrace(read(fakeLog));
    return [
      running ? `fake Claude App 运行中（pid ${running.pid}，${running.direct ? '直接连，靠 TUN 和防直连' : `走 Clash 端口 ${port()}`}）` : 'fake Claude App 没在运行',
      t.requests ? `已请求 ${t.requests} 次 ${FAKE_TRACE_URL}，最近一次：${t.ip ? `出口 ${t.ip}` : `失败（${t.error}）`}` : '还没有请求记录',
      `程序 ${fakeExe}，记录 ${fakeLog}`,
    ];
  }

  async function fakeClaude(cmd: 'start' | 'stop' | 'status', opts: { direct?: boolean } = {}): Promise<Result> {
    const running = await fakeRunning();
    if (cmd === 'status') return { ok: !!running, lines: fakeLines(running), reason: running ? undefined : 'fake Claude App 没在运行' };
    if (cmd === 'stop') {
      if (running) await p.killProcesses([running.pid]);
      p.fs.remove(fakePidFile);
      return done([running ? `已关掉 fake Claude App（pid ${running.pid}）。` : 'fake Claude App 本来就没在运行。']);
    }
    if (running) return done(['fake Claude App 已经在运行。', ...fakeLines(running)]);
    const curl = p.fs.readBytes(p.systemCurl());
    if (!curl) return failed(`找不到系统自带的 curl（${p.systemCurl()}）`);
    if (!p.fs.exists(fakeExe)) p.fs.writeBytes(fakeExe, curl, 0o700);
    // Straight out only where the netguard rules already hold it in; otherwise a missing TUN would show the real IP
    if (opts.direct && !(await p.netguardCovers(fakeExe))) {
      return failed(p.os === 'win' ? '防直连规则还没盖到 fake Claude App（每分钟同步一次），过一分钟再试' : 'Mac 上的防直连按 Anthropic 签名放行，盖不到 fake Claude App，只能走 Clash 端口（不加 --direct）');
    }
    p.fs.writeText(fakeLog, '');
    const pid = await p.startDetached(fakeExe, fakeArgs(opts.direct ? null : `http://127.0.0.1:${port()}`), fakeLog);
    if (pid === null) return failed('fake Claude App 没有启动起来');
    p.fs.writeText(fakePidFile, JSON.stringify({ pid, direct: !!opts.direct }));
    log(`fake claude started ${pid}${opts.direct ? ' direct' : ''}`);
    return done([`已启动 fake Claude App（pid ${pid}），每 10 秒请求一次 ${FAKE_TRACE_URL}。后台守卫把它当 Claude 管。`, `看结果：claude-buddy fake-claude status；关掉：claude-buddy fake-claude stop`]);
  }

  /** Restore (R-01): the fake App closed and its folder gone */
  async function fakeRemove(): Promise<boolean> {
    if (!p.fs.exists(fakeDir)) return false;
    await fakeClaude('stop');
    p.fs.remove(fakeDir);
    return true;
  }

  // ---------- 一键还原 (R-01) ----------

  const skillLinks = () => [path.join(p.home, '.codex', 'skills', 'claudebuddy'), path.join(p.home, '.claude', 'skills', 'claudebuddy')]
    .filter(f => { const t = p.fs.readLink(f); return !!t && path.resolve(path.dirname(f), t) === path.resolve(d.skillDir); });

  async function restoreFacts(): Promise<RestoreFacts> {
    const s = store.load();
    return {
      override: hasOverride(read(clashFile('override.yaml'))) || p.fs.exists(clashFile('override', `${OVERRIDE_ID}.yaml`)),
      guard: await p.guardInstalled(), netguard: s.ours.netguard && (await p.netguardStatus()), skillLinks: skillLinks().length,
      claudeCodeProxy: s.ours.claudeCodePort !== null && hasProxy(read(path.join(p.home, '.claude', 'settings.json')), s.ours.claudeCodePort),
      clashAutostart: s.ours.clashAutostart,
    };
  }

  async function restore(): Promise<Result> {
    const f = await restoreFacts();
    const s = store.load();
    const lines: string[] = [];
    if (f.override) {
      const index = read(clashFile('override.yaml'));
      if (index) p.fs.writeText(clashFile('override.yaml'), removeOverrides(index, [OVERRIDE_ID]));
      p.fs.remove(clashFile('override', `${OVERRIDE_ID}.yaml`));
      const work = read(workFile);
      const cleaned = work ? mergeIntoWork(work, null) : null;
      if (cleaned && (await p.clashRunning())) { p.fs.writeText(workFile, cleaned); await d.clash.reload(workFile); }
      lines.push('已删掉 Clash Party 里 ClaudeBuddy 加的规则。');
    }
    if (f.guard) { await p.removeGuard(); lines.push('已卸掉后台守卫。'); }
    if (f.netguard) lines.push((await p.netguardUninstall()) ? '已删掉防直连规则。' : '防直连规则没删（没有输入电脑密码），可以稍后再还原一次。');
    if (f.claudeCodeProxy) {
      const file = path.join(p.home, '.claude', 'settings.json');
      const next = withoutProxy(read(file), s.ours.claudeCodePort!);
      if (next) p.fs.writeText(file, next);
      lines.push('已删掉 Claude Code 的代理设置。');
    }
    if (f.clashAutostart) { await p.setClashAutostart(false); lines.push('已关掉 Clash Party 开机自启。'); }
    for (const link of skillLinks()) p.fs.remove(link);
    if (f.skillLinks) lines.push('已删掉 AI 里的 ClaudeBuddy skill。');
    if (await fakeRemove()) lines.push('已关掉并删掉 fake Claude App。');
    store.update(x => { Object.assign(x, { ...x, setupDoneAt: null, lastCheck: null, ours: { clashAutostart: false, claudeCodePort: null, netguard: false } }); });
    store.saveGuard({ pid: null, tickAt: null, exitIp: null, blocked: null, hold: null });
    log('restored');
    return done([...lines, 'Claude 和 Clash Party 都保留着。']);
  }

  // ---------- the background guard (G-01..G-05) ----------

  /** persist: keep every later start closed until the 30-second check sees the locked IP again (an IP drift, G-02) */
  function block(reason: string, title: string, persist = true): void {
    if (persist) store.updateGuard(g => { g.blocked = reason; });
    store.saveKills(addKill(store.kills(), { at: d.now(), reason }));
    d.notify(title, reason.replace(/^阻止启动 · /, ''));
    log(`guard: ${reason}`);
  }

  /** Every 30 seconds (G-02, G-03) */
  async function guardTick(): Promise<void> {
    const s = store.load();
    const exit = await guardExitNow();
    await remember(exit);
    const verdict = tickVerdict({ lockedIp: s.lockedIp, exitIp: exit, systemZone: p.systemZone(), lockedZone: s.lockedZone, tzGate: s.tzGate, now: d.now() });
    const g = store.updateGuard(x => { x.tickAt = d.now(); x.exitIp = exit; if (verdict.allow && exit && exit === s.lockedIp) x.blocked = null; });
    if (verdict.allow) return;
    const pids = (await p.claudeProcesses()).map(x => x.pid);
    if (pids.length) await p.killProcesses(pids);
    if (g.blocked !== verdict.reason || pids.length) block(verdict.reason, '已拦截 Claude');
  }

  /** A Claude process just started (G-02..G-05): checked while paused, then let go or closed */
  async function guardLaunch(pids: number[]): Promise<boolean> {
    const s = store.load();
    const g = store.guard();
    if (g.hold) { await p.killProcesses(pids); block(`阻止启动 · ${g.hold.reason}`, '已阻止 Claude 启动', false); return false; }
    // Already held closed (G-02 「阻止它再启动」): closed at once, no check in between; the 30-second check lifts it
    if (g.blocked) { await p.killProcesses(pids); block(`阻止启动 · ${g.blocked.replace(/^阻止启动 · /, '')}`, '已阻止 Claude 启动'); return false; }
    await p.pauseProcesses(pids, true);
    const exit = await guardExitNow(5000);
    await remember(exit);
    const verdict = launchVerdict({ lockedIp: s.lockedIp, exitIp: exit, systemZone: p.systemZone(), lockedZone: s.lockedZone, tzGate: s.tzGate, now: d.now() });
    if (!verdict.allow) {
      await p.killProcesses([...new Set([...pids, ...(await p.claudeProcesses()).map(x => x.pid)])]);
      block(verdict.reason, '已阻止 Claude 启动', !!exit && exit !== s.lockedIp);
      return false;
    }
    await p.pauseProcesses(pids, false);
    store.updateGuard(x => { x.blocked = null; x.exitIp = exit; });
    // G-05: purity once per start, reported, never in the way
    if (s.lockedIp) void purityOf(s.lockedIp).then(pur => { if (pur && !pur.clean) d.notify('IP 纯净度不达标', `${s.lockedIp} · 纯净度 ${pur.purity ?? '—'}`); }).catch(() => undefined);
    return true;
  }

  // ---------- status (L-01) ----------

  async function status(): Promise<{ text: string; configured: boolean; steps: Step[] }> {
    const s = store.load();
    const steps = await stepsNow();
    const g = store.guard();
    const next = firstOpen(steps);
    const days = s.source && s.source !== 'own' ? daysLeft(s.expiresOn, d.now()) : null;
    const source = { token: 'HumansLive 订单（API 令牌）', account: 'HumansLive 订单（会员）', guest: 'HumansLive 订单（游客）', own: '自己的固定 IP' };
    const rows: [string, string][] = [
      ['锁定 IP', s.lockedIp ? `${s.lockedIp}（${source[s.source ?? 'own']}）` : '还没有'],
      ['到期', s.source === 'own' ? '—' : s.expiresOn ? `${s.expiresOn}${days === null ? '' : days < 0 ? '（已过期）' : `（剩 ${days} 天）`}` : '未知'],
      ['Clash Party', !p.clashInstalled() ? '没装' : (await p.clashRunning()) ? '运行中' : '未运行'],
      ...steps.filter(st => !['ip', 'clash', 'guard', 'check'].includes(st.id)).map(st => [st.title, st.done ? '✓' : '✕'] as [string, string]),
      ['后台守卫', (await p.guardInstalled()) ? (g.blocked ? `拦截中：${g.blocked}` : '运行中') : '没装'],
      ['最近一次检测', s.lastCheck ? `${killTime(s.lastCheck.at)} · ${badCount(s.lastCheck.rows) ? `${badCount(s.lastCheck.rows)} 项异常` : '全部通过'}` : '还没测'],
    ];
    const conclusion = next ? `还没配好。下一步（${next.title}）：${next.todo}` : '已配好，Claude 只走锁定 IP。';
    return { text: table(rows, conclusion), configured: !next && !!s.setupDoneAt, steps };
  }

  function checkTable(rows: CheckRow[] | ChecksView['rows']): string {
    const bad = rows.filter(r => r.status === 'bad').length;
    return table(rows.map(r => [r.label, `${STATUS_MARK[r.status]} ${r.value}`] as [string, string]),
      bad ? `${bad} 项异常，按 claude-buddy fix <项> 修（claude-buddy fix 不带参数列出能修的）。` : '全部通过，可以打开 Claude 了。');
  }

  // ---------- reads for the App ----------

  return {
    store, check, status, checkTable, setup, fix, sync, restore, fakeClaude, applyRules, guardTick, guardLaunch, guardExitNow,
    restoreFacts, restorePlan: async () => restorePlan(await restoreFacts()),
    protectPage: async () => page(store.load(), await p.netguardStatus()),
    aiPrompt: () => aiFixPrompt(store.load().lastCheck?.rows ?? [], p.os),
    renewUrl: () => { const s = store.load(); return s.renewUrl ?? s.orderUrl ?? null; },
    kills: (): KillView[] => store.kills().map(k => ({ time: killTime(k.at), reason: k.reason })),
    async purity(ip?: string): Promise<PurityView> {
      const target = ip ?? store.load().lockedIp;
      if (!target) return { ok: false, ip: null, purity: null, word: '', rows: [], reason: '还没有锁定 IP' };
      if (!isIpv4(target)) return { ok: false, ip: target, purity: null, word: '', rows: [], reason: 'IP 格式不对' };
      const pur = await purityOf(target);
      if (!pur) return { ok: false, ip: target, purity: null, word: '', rows: [], reason: '没查到，稍后再试' };
      const typeName = { residential: '住宅', business: '商业宽带', datacenter: '机房', mobile: '移动网络', unknown: '未知' }[pur.type];
      return {
        ok: true, ip: target, purity: pur.purity, word: purityWord(pur.purity),
        rows: [
          { label: 'IP', value: target, status: 'info', tip: '' },
          { label: '所在地', value: [pur.country === 'US' ? '美国' : pur.country, cityName(pur.city)].filter(Boolean).join(' · ') || '—', status: 'info', tip: '' },
          { label: '类型', value: typeName, status: pur.type === 'datacenter' ? 'bad' : pur.type === 'unknown' ? 'info' : 'ok', tip: '住宅 IP 比机房 IP 更不容易被标记' },
          { label: '原生', value: pur.broadcast === null ? '—' : pur.broadcast ? '广播' : '原生', status: pur.broadcast ? 'risk' : pur.broadcast === null ? 'info' : 'ok', tip: '原生 IP 的注册地和所在地一致，更可信' },
          { label: '运营商', value: pur.asn ?? '—', status: 'info', tip: '' },
          { label: '代理标记', value: pur.flagged ? '有' : '无', status: pur.flagged ? 'risk' : 'ok', tip: '有没有被 IP 库标成代理或 VPN' },
          { label: '风险分', value: pur.score === null ? '—' : String(pur.score), status: pur.score === null ? 'info' : pur.score <= 40 ? 'ok' : 'risk', tip: '越低越好' },
        ],
      };
    },
    nudgeClose() { store.update(x => { x.nudgeClosed = nudgeOf(x, distinctIps(store.history(), d.now())); }); },
    setTzGate(on: boolean) { store.update(x => { x.tzGate = on; }); },
    async netguardOff(): Promise<Result> {
      if (!(await p.netguardUninstall())) return failed('没关成（没有输入电脑密码）。');
      store.update(x => { x.ours.netguard = false; });
      return done(['防直连已关闭。']);
    },
    groupName: GROUP,
    clashRunning: () => p.clashRunning(),
    netguardOn: () => p.netguardStatus(),
  };
}

export type Engine = ReturnType<typeof createEngine>;
