// L2: the main-process entry (electron/app.ts) in its three modes, with Electron mocked and the sandbox platform.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REPO } from '../helpers/rig';
import { startWorld } from '../fakes/world.mjs';
import { startConfigServer } from '../fakes/config-server.mjs';

const DIST = path.join(REPO, 'electron');
let root: string;
let world: any;
let config: any;
let exits: number[];
let out: string[];
let ipc: Map<string, (e: unknown, a?: unknown) => Promise<any>>;
let windows: any[];
const argv0 = process.argv;
const env0 = { ...process.env };

function mockElectron(opts: { packaged?: boolean; lock?: boolean; debugSwitch?: boolean } = {}) {
  const listeners = new Map<string, ((...a: unknown[]) => void)[]>();
  const app = {
    isPackaged: !!opts.packaged, getAppPath: () => REPO, getVersion: () => '26.11.1', getPath: () => path.join(root, 'downloads'),
    setPath: vi.fn(), commandLine: { hasSwitch: (s: string) => !!opts.debugSwitch && s === 'inspect', appendSwitch: vi.fn() },
    on: (e: string, fn: (...a: unknown[]) => void) => { listeners.set(e, [...(listeners.get(e) ?? []), fn]); },
    whenReady: () => Promise.resolve(), exit: (c: number) => { exits.push(c); }, quit: vi.fn(), dock: { hide: vi.fn() },
    requestSingleInstanceLock: () => opts.lock !== false, getPreferredSystemLanguages: () => ['en-US'], getSystemLocale: () => 'en-US',
    getLoginItemSettings: () => ({ openAtLogin: false }), setLoginItemSettings: vi.fn(),
  };
  class Win {
    webContents = { on: vi.fn(), setWindowOpenHandler: vi.fn(), send: vi.fn() };
    listeners = new Map<string, () => void>();
    constructor(public opts: unknown) { windows.push(this); }
    removeMenu() {} once() {} loadFile() {} isDestroyed() { return false; } isMinimized() { return false; } restore() {} focus() {}
    on(e: string, fn: () => void) { this.listeners.set(e, fn); }
  }
  vi.doMock('electron', () => ({
    app, BrowserWindow: Win, WebContentsView: class {}, nativeTheme: { shouldUseDarkColors: false },
    screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1920, height: 1080 } }) },
    Notification: Object.assign(class { show() {} }, { isSupported: () => true }),
    net: { isOnline: () => true, fetch: async (url: string) => new Response(url.includes('network-check') ? 'ok' : 'x', { status: url.includes('network-check') ? 200 : 404 }) },
    powerMonitor: { on: vi.fn() }, shell: { openExternal: vi.fn(), openPath: vi.fn(async () => '') },
    session: { fromPartition: () => ({ cookies: { get: async () => [] }, clearStorageData: async () => undefined }) },
    ipcMain: { removeHandler: (c: string) => ipc.delete(c), handle: (c: string, fn: any) => ipc.set(c, fn) },
  }));
  return { app, listeners };
}

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-entry-'));
  world = await startWorld();
  config = await startConfigServer();
  fs.mkdirSync(path.join(root, 'home'), { recursive: true });
  fs.writeFileSync(path.join(root, 'os.json'), JSON.stringify({ controller: world.socketPath }));
  exits = []; out = []; ipc = new Map(); windows = [];
  vi.resetModules();
  process.env.CLAUDEBUDDY_SANDBOX = root;
  process.env.CLAUDEBUDDY_ENDPOINTS = JSON.stringify(world.endpoints);
  process.env.CLAUDEBUDDY_NETWORK_URLS = JSON.stringify([world.networkCheck]);
  process.env.CLAUDEBUDDY_LANGS = 'en-US;zh-CN';
  process.env.CLAUDEBUDDY_REMOTE_URLS = JSON.stringify([config.jsdelivrUrl]);
  process.env.CLAUDEBUDDY_REMOTE_KEY = config.publicKey;
  vi.spyOn(process.stdout, 'write').mockImplementation((t: any) => { out.push(String(t)); return true; });
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.doUnmock('electron');
  process.argv = argv0;
  process.env = { ...env0 };
  await world.close();
  await config.close();
  fs.rmSync(root, { recursive: true, force: true });
});
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 5)); };

describe('app entry', () => {
  it('L-01 `claude-buddy` runs this build\'s own claude-buddy script inside ClaudeBuddy and exits with its code', async () => {
    mockElectron();
    process.argv = ['electron', REPO, '--run-script', path.join(DIST, 'cli', 'claude-buddy.js'), 'status'];
    await import('../../electron/app');
    await settle(60);
    expect(out.join('')).toContain('结论：还没配好');
    expect(exits).toEqual([1]);
  });

  it('Z-02 any other script is refused (the runAsNode fuse is off; only our own two scripts run)', async () => {
    mockElectron();
    const exit = vi.spyOn(process, 'exit').mockImplementation(((c: number) => { throw new Error(`exit ${c}`); }) as never);
    process.argv = ['electron', REPO, '--run-script', '/tmp/evil/claude-buddy.js'];
    await expect(import('../../electron/app')).rejects.toThrow('exit 2');
    expect(exit).toHaveBeenCalledWith(2);
  });

  it('Z-02 a release build refuses a debugging switch and drops the test variables', async () => {
    mockElectron({ packaged: true, debugSwitch: true });
    process.argv = ['electron', REPO];
    await import('../../electron/app');
    expect(exits).toContain(1);
    expect(process.env.CLAUDEBUDDY_SANDBOX).toBeUndefined();
  });

  it('G-01 the guard mode starts the guard loop with no window; a second guard leaves', async () => {
    mockElectron();
    vi.useFakeTimers({ toFake: ['setInterval'] });
    process.argv = ['electron', REPO, '--run-script', path.join(DIST, 'main', 'guard-daemon.js')];
    await import('../../electron/app');
    await settle();
    const guard = JSON.parse(fs.readFileSync(path.join(root, 'home', '.claudebuddy', 'guard.json'), 'utf8'));
    expect(guard.pid).toBe(process.pid);
    expect(windows).toHaveLength(0);
    vi.resetModules();
    mockElectron();
    fs.writeFileSync(path.join(root, 'home', '.claudebuddy', 'guard.json'), JSON.stringify({ ...guard, pid: process.ppid }));
    await import('../../electron/app');
    await settle();
    expect(exits).toContain(0);
    vi.useRealTimers();
  });

  it('S-04 the window mode installs the skill, registers every IPC channel and opens one window', async () => {
    const { listeners } = mockElectron();
    vi.useFakeTimers({ toFake: ['setInterval'] });
    process.argv = ['electron', REPO];
    await import('../../electron/app');
    await settle(60);
    expect(fs.readFileSync(path.join(root, 'home', '.claudebuddy', 'skill', 'SKILL.md'), 'utf8')).toContain('name: claudebuddy');
    expect(windows).toHaveLength(1);
    expect(ipc.has('buddy:protect:get')).toBe(true);
    expect(await ipc.get('buddy:network:check')!({})).toEqual({ ok: true });
    const state = await ipc.get('buddy:app:state')!({});
    expect(state).toMatchObject({ version: '26.11.1', configured: false });
    expect((await ipc.get('buddy:settings:get')!({})).autostart).toBe(false);
    await ipc.get('buddy:settings:set')!({}, { key: 'autostart', value: true });
    expect(fs.existsSync(path.join(root, 'login-item'))).toBe(true);
    await ipc.get('buddy:settings:set')!({}, { key: 'autostart', value: false });
    // the window's focus checks the version; a second start focuses the window
    windows[0].listeners.get('focus')?.();
    listeners.get('second-instance')?.[0]();
    listeners.get('before-quit')?.[0]();
    windows[0].listeners.get('closed')?.();
    vi.useRealTimers();
  });

  it('Z-02 a second window start quits at once (single instance)', async () => {
    const { app } = mockElectron({ lock: false });
    process.argv = ['electron', REPO];
    await import('../../electron/app');
    expect(app.quit).toHaveBeenCalled();
  });
});
