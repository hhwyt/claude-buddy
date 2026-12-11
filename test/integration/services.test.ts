// L2: the IPC handlers (services.ts) and the update logic (updates.ts) on the real engine, the sandbox platform, the
// fake world and an in-memory release server.
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { validateRemote } from '../../electron/core/remote';
import type { RightBrowser } from '../../electron/main/browser';
import { createServices } from '../../electron/main/services';
import { createUpdates, RELEASES_REPO } from '../../electron/main/updates';
import { boundRig, REPO, rig } from '../helpers/rig';
import { TEST_PUBLIC_KEY, testSign } from '../fakes/remote-test-key.mjs';

type Rig = Awaited<ReturnType<typeof rig>>;
let r: Rig | null = null;
afterEach(async () => { await r?.close(); r = null; });

const bundledText = fs.readFileSync(path.join(REPO, 'remote', 'config.json'), 'utf8');
const bundled = validateRemote(bundledText)!;
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

function release(version: string, installer: Uint8Array, over: Record<string, unknown> = {}) {
  const asset = `https://github.com/${RELEASES_REPO}/releases/download/v${version}/ClaudeBuddy-${version}.dmg`;
  const cfg = { ...JSON.parse(bundledText), latest: { version, notes: '更快了', macUrl: asset, winUrl: asset, macSha256: sha(installer) }, ...over };
  return { asset, text: JSON.stringify(cfg) };
}

function world(rr: Rig, opts: { config?: string | null; installer?: Uint8Array; failAt?: number } = {}) {
  const events: { event: string; payload: unknown }[] = [];
  const opened: string[] = [];
  const browserCalls: string[] = [];
  let failAt = opts.failAt ?? -1;
  const updates = createUpdates({
    fs: rr.rt.platform.fs, store: rr.store, version: '26.11.1', os: 'mac', remoteUrls: ['cfg'], bundled, publicKey: TEST_PUBLIC_KEY,
    fetchText: async url => {
      if (opts.config === null || opts.config === undefined) throw new Error('offline');
      return url.endsWith('.sig') ? testSign(opts.config) : opts.config;
    },
    fetchBytes: async () => { throw new Error('no blockmap'); },
    fetchRange: async (_url, start, end) => {
      const data = opts.installer!;
      if (failAt >= 0 && start >= failAt) { failAt = -1; throw new Error('ECONNRESET'); }
      return { data: data.subarray(start, Math.min(end + 1, data.length)), total: data.length };
    },
    runInstaller: async file => { opened.push(file); },
    emit: (event, payload) => events.push({ event, payload }), now: () => Date.now(), log: line => rr.rt.log(line),
  });
  const browser: RightBrowser = {
    open: async url => { browserCalls.push(url); }, close: () => browserCalls.push('close'), back: () => browserCalls.push('back'),
    reload: () => browserCalls.push('reload'), state: () => ({ open: false, url: '', canGoBack: false, width: 0 }), showLast: async () => { browserCalls.push('show'); },
  };
  let loginItem = false;
  const svc = createServices({
    engine: rr.engine, updates, browser, fs: rr.rt.platform.fs, version: '26.11.1', os: 'mac', emit: (event, payload) => events.push({ event, payload }),
    notify: (t, b) => rr.notes.push(`${t}｜${b}`), loginItem: { get: () => loginItem, set: on => { loginItem = on; } }, loggedIn: async () => true,
    clearBrowserData: async () => { browserCalls.push('clear'); }, downloadsDir: path.join(rr.root, 'downloads'),
    communityQr: async () => ({ wechatQr: null, xhsQr: null }), now: () => Date.now(),
  });
  const h = svc.handlers as Record<string, (a?: unknown) => Promise<any>>;
  return { h, updates, events, opened, browserCalls };
}

describe('services', () => {
  it('S-03 the 开始 page asks until setup is done; then it checks, notifies once and comes in', async () => {
    r = await boundRig({ os: { luluReady: false } });
    const w = world(r);
    expect(await w.h['start:poll']()).toEqual({ configured: false });
    r.setOs({ luluReady: true });
    await r.engine.setup();
    expect(await w.h['start:poll']()).toEqual({ configured: true });
    expect(await w.h['start:poll']()).toEqual({ configured: true });
    expect(r.notes.filter(n => n.startsWith('已配好'))).toEqual(['已配好｜Claude 只走 203.0.113.10']);
    expect(w.events.some(e => e.event === 'configured')).toBe(true);
    const state = await w.h['app:state']();
    expect(state).toMatchObject({ configured: true, os: 'mac', version: '26.11.1' });
    expect(state.setupPrompt).toContain('~/.claudebuddy/skill');
  });

  it('M-02 shop links come from the signed config with utm_source=claudebuddy and the version; renew uses the order', async () => {
    r = await boundRig();
    const w = world(r);
    for (const item of ['ip', 'kyc', 'subs', 'login', 'renew', 'order']) await w.h['shop:open']({ item });
    const urls = w.browserCalls.map(u => new URL(u));
    expect(urls.every(u => u.hostname === 'shop.humanslive.ai' && u.searchParams.get('utm_source') === 'claudebuddy' && u.searchParams.get('v') === '26.11.1')).toBe(true);
    expect(urls[0].pathname).toBe('/products/us-static-ip-30d');
    expect(urls[4].pathname).toBe('/me/wallet');
    expect(urls[5].pathname).toBe('/orders/DJ0001');
    await w.h['browser:show'](); await w.h['browser:close'](); await w.h['browser:back'](); await w.h['browser:reload']();
    expect(w.browserCalls.slice(-4)).toEqual(['show', 'close', 'back', 'reload']);
  });

  it('F-01 fixes through IPC say what happened in plain words and recheck', async () => {
    r = await boundRig();
    const w = world(r);
    r.setOs({ zone: 'Asia/Shanghai', adminAccepts: false });
    const refused = await w.h['fix:run']({ kind: 'tz' });
    expect(refused).toEqual({ ok: false, reason: '修复没成功：时区没改成（没有输入电脑密码）。' });
    r.setOs({ adminAccepts: true });
    expect(await w.h['fix:run']({ kind: 'tz' })).toMatchObject({ ok: true });
    expect(r.notes.at(-1)).toContain('已恢复');
    expect(w.events.filter(e => e.event === 'step').map(e => (e.payload as { state: string }).state)).toEqual(['start', 'fail', 'start', 'done']);
    const rw = await w.h['clash:rewrite']();
    expect(rw.ok).toBe(true);
  });

  it('E-01 E-02 settings: guard state, 时区检查, 开机自启, 防直连 on and off, 拦截记录, logout', async () => {
    r = await boundRig();
    await r.engine.setup();
    const w = world(r);
    await r.engine.guardTick();
    let s = await w.h['settings:get']();
    expect(s).toMatchObject({ guardRunning: true, blocked: false, lockedIp: '203.0.113.10', tzGate: true, netguard: true, autostart: false, shopOrder: true, clashRunning: true, loggedIn: true });
    await w.h['settings:set']({ key: 'tzGate', value: false });
    await w.h['settings:set']({ key: 'autostart', value: true });
    expect(await w.h['netguard:set']({ on: false })).toEqual({ ok: true, reason: undefined });
    s = await w.h['settings:get']();
    expect(s).toMatchObject({ tzGate: false, autostart: true, netguard: false });
    r.setOs({ adminAccepts: false });
    expect((await w.h['netguard:set']({ on: true })).ok).toBe(false);
    expect((await w.h['netguard:set']({ on: false })).ok).toBe(false);
    expect(await w.h['kills:get']()).toEqual(r.engine.kills());
    await w.h['account:logout']();
    expect(w.browserCalls).toContain('clear');
    expect((await w.h['purity:query']({})).ok).toBe(true);
    expect((await w.h['aifix:prompt']()).text).toContain('请帮我修复');
    await w.h['nudge:close']();
    expect((await w.h['protect:get']()).ip).toBe('203.0.113.10');
  });

  it('E-03 导出日志 writes a report with secrets masked; H-01 the same report goes to the clipboard', async () => {
    r = await boundRig();
    const w = world(r);
    await w.h['checks:run']();
    r.rt.log('login password: hunter22 Bearer tok_secret_123456');
    const out = await w.h['log:export']();
    const text = fs.readFileSync(out.file, 'utf8');
    expect(text).toContain('ClaudeBuddy 26.11.1');
    expect(text).toContain('Cloudflare 出口');
    expect(text).not.toContain('hunter22');
    expect(text).not.toContain('tok_secret_123456');
    expect((await w.h['help:report']()).text).toBe(text);
  });

  it('R-01 restore through IPC lists, removes and lets the 开始 page notify again', async () => {
    r = await boundRig();
    await r.engine.setup();
    const w = world(r);
    expect((await w.h['restore:plan']()).lines.length).toBeGreaterThan(0);
    expect((await w.h['restore:run']()).ok).toBe(true);
    expect((await w.h['restore:plan']()).lines).toEqual([]);
  });
});

describe('updates', () => {
  it('U-01 the version comes from the signed remote config; offline it is not allowed and says so', async () => {
    r = await rig();
    const off = world(r);
    expect(await off.h['update:check']()).toEqual({ kind: 'offline' });
    expect(await off.updates.allowed()).toBe(false);
    expect(off.events.some(e => e.event === 'versionStatus' && e.payload === 'offline')).toBe(true);
    expect(await off.h['update:install']()).toEqual({ ok: false, reason: '连不上网，稍后再试' });
    expect(await off.h['upgrade:run']()).toEqual({ ok: false, reason: '连不上网，请检查网络后重试。' });
    const same = world(r, { config: bundledText });
    expect(await same.h['update:check']()).toEqual({ kind: 'latest' });
    expect(await same.updates.allowed()).toBe(true);
    expect(await same.h['upgrade:run']()).toEqual({ ok: false, reason: '当前版本不用升级。' });
    expect(same.h['upgrade:skip']()).toEqual({ ok: false, reason: '先点立即升级' });
  });

  it('U-02 a normal update is announced (no dialog) and installs after a checked download; 稍后 hides it for a day', async () => {
    r = await rig();
    const installer = new Uint8Array(Buffer.from('ClaudeBuddy 26.11.2 '.repeat(2000)));
    const rel = release('26.11.2', installer);
    const w = world(r, { config: rel.text, installer });
    expect(await w.h['update:check']()).toMatchObject({ kind: 'new', version: '26.11.2', notes: '更快了' });
    expect(w.events.filter(e => e.event === 'update')).toHaveLength(1);
    expect(await w.h['update:install']()).toEqual({ ok: true });
    expect(w.opened).toEqual([]);
    expect(await w.h['update:install']()).toEqual({ ok: true });
    expect(w.opened[0]).toMatch(/ClaudeBuddy-26\.11\.2\.dmg$/);
    await w.h['update:dismiss']({ version: '26.11.2' });
    w.events.length = 0;
    await w.h['update:check']();
    expect(w.events.filter(e => e.event === 'update')).toHaveLength(0);
  });

  it('U-03 a forced upgrade locks the window only (the guard never asks); the floor never goes down', async () => {
    r = await boundRig();
    const installer = new Uint8Array(Buffer.from('x'.repeat(50_000)));
    const rel = release('26.12.1', installer, { minVersion: '26.12.1' });
    const w = world(r, { config: rel.text, installer });
    await w.updates.refresh();
    expect(w.updates.upgradeRequired()).toMatchObject({ version: '26.12.1' });
    expect(await w.updates.allowed()).toBe(false);
    // the guard goes on as before: it never looks at versions
    await r.engine.guardTick();
    expect(r.store.guard().tickAt).not.toBeNull();
    // a later config with a lower minimum does not lift it
    const lower = world(r, { config: release('26.12.1', installer, { minVersion: '0.0.0' }).text, installer });
    await lower.updates.refresh();
    expect(lower.updates.upgradeRequired()).toMatchObject({ version: '26.12.1' });
    expect(await w.h['upgrade:run']()).toEqual({ ok: true });
    expect(w.opened).toHaveLength(1);
  });

  it('U-04 a dropped download resumes where it stopped; a failure says why plainly, logs the real reason and can be skipped this run', async () => {
    r = await rig();
    const installer = new Uint8Array(Buffer.from('y'.repeat(9 * 1024 * 1024)));
    const rel = release('26.12.1', installer, { minVersion: '26.12.1' });
    const w = world(r, { config: rel.text, installer, failAt: 4 * 1024 * 1024 });
    const first = await w.h['upgrade:run']();
    expect(first).toEqual({ ok: false, reason: '下载到一半断了，网络不稳。可以重试，会接着下载。' });
    expect(fs.readFileSync(r.store.logFile, 'utf8')).toContain('ECONNRESET');
    const part = path.join(r.paths.buddyDir, 'downloads', 'ClaudeBuddy-26.12.1.dmg.part');
    expect(fs.statSync(part).size).toBe(4 * 1024 * 1024);
    expect(w.h['upgrade:skip']()).toEqual({ ok: true });
    expect(w.updates.upgradeRequired()).toBeNull();
    expect(w.events.some(e => e.event === 'upgradeRequired' && e.payload === null)).toBe(true);
    // a new run asks again, and 重试 continues from the part already there
    const again = world(r, { config: rel.text, installer });
    expect(await again.h['upgrade:run']()).toEqual({ ok: true });
    expect(fs.existsSync(part)).toBe(false);
    // a release whose bytes do not match the signed checksum is refused
    const bad = world(r, { config: release('26.12.2', new Uint8Array([1]), { minVersion: '26.12.2' }).text, installer });
    expect((await bad.h['upgrade:run']()).reason).toBe('下载的更新包不完整，请再试一次。');
    const notGithub = world(r, { config: JSON.stringify({ ...JSON.parse(rel.text), minVersion: '26.12.1', latest: { ...JSON.parse(rel.text).latest, macUrl: 'https://cdn.jsdelivr.net/x.dmg' } }), installer });
    expect((await notGithub.h['update:install']()).reason).toBe('更新包的信息不对，请稍后再试。');
  });

  it('U-04 only the changed blocks are fetched when the running version\'s installer is on disk', async () => {
    r = await rig();
    const block = (s: string) => Buffer.from(s.repeat(1000));
    const oldFile = Buffer.concat([block('a'), block('b'), block('c')]);
    const newFile = new Uint8Array(Buffer.concat([block('a'), block('X'), block('c')]));
    const map = (parts: Buffer[]) => gzipSync(JSON.stringify({ files: [{ checksums: parts.map(p => sha(p)), sizes: parts.map(p => p.length) }] }));
    fs.mkdirSync(path.join(r.paths.buddyDir, 'downloads'), { recursive: true });
    fs.writeFileSync(path.join(r.paths.buddyDir, 'downloads', 'ClaudeBuddy-26.11.1.dmg'), oldFile);
    const rel = release('26.11.2', newFile);
    const fetched: [number, number][] = [];
    const updates = createUpdates({
      fs: r.rt.platform.fs, store: r.store, version: '26.11.1', os: 'mac', remoteUrls: ['cfg'], bundled, publicKey: TEST_PUBLIC_KEY,
      fetchText: async url => (url.endsWith('.sig') ? testSign(rel.text) : rel.text),
      fetchBytes: async url => new Uint8Array(url.includes('26.11.1') ? map([block('a'), block('b'), block('c')]) : map([block('a'), block('X'), block('c')])),
      fetchRange: async (_u, s, e) => { fetched.push([s, e]); return { data: newFile.subarray(s, e + 1), total: newFile.length }; },
      runInstaller: async () => undefined, emit: () => undefined, now: () => Date.now(), log: () => undefined,
    });
    expect(await updates.install()).toEqual({ ok: true });
    expect(fetched).toEqual([[1000, 1999]]);
  });
});
