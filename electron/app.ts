// ClaudeBuddy main process entry. Three ways this program runs:
//   ClaudeBuddy                                  the window
//   ClaudeBuddy --run-script <dist>/cli/claude-buddy.js …  `claude-buddy` (resources/bin/claude-buddy wraps it) for the user's AI (L-01)
//   ClaudeBuddy --run-script <dist>/main/guard-daemon.js   the background guard, started at login (G-01)
// The runAsNode fuse is off (Z-02), so only these two scripts of this very build are accepted; anything else exits 2.
// Test runs: CLAUDEBUDDY_SANDBOX=<dir> (sandbox platform), CLAUDEBUDDY_ENDPOINTS / CLAUDEBUDDY_REMOTE_URLS /
// CLAUDEBUDDY_NETWORK_URLS (fake servers), CLAUDEBUDDY_REMOTE_KEY (the test signing key). Release builds strip them all.
import { app, Notification, nativeTheme, net, powerMonitor, session, shell, type BrowserWindow } from 'electron';
import * as nfs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCli } from './cli/claude-buddy';
import { REMOTE_CONFIG_URLS, validateRemote } from './core/remote';
import { REMOTE_CONFIG_PUBLIC_KEY } from './core/remote-key';
import { BROWSER_PARTITION, createRightBrowser, electronViewHost, pageUrlAllowed } from './main/browser';
import { otherGuardAlive, startGuard } from './main/guard-daemon';
import { debugSwitchesIn, debuggable, removeTestEnvironment } from './main/hardening';
import { httpGet } from './main/http';
import { registerIpc, sendEvent } from './main/ipc';
import { NETWORK_READ_CHANNELS, VERSION_FREE_CHANNELS } from './main/ipc-contract';
import { checkInternet, NetworkGate } from './main/network-gate';
import { createRuntime, installSkill, type RuntimeHost } from './main/runtime';
import { createServices } from './main/services';
import { createUpdates } from './main/updates';
import { createMainWindow } from './main/window';

const os: 'mac' | 'win' = process.platform === 'win32' ? 'win' : 'mac';
const CLI_SCRIPT = path.join(__dirname, 'cli', 'claude-buddy.js');
const GUARD_SCRIPT = path.join(__dirname, 'main', 'guard-daemon.js');
const runAt = process.argv.indexOf('--run-script');
const script = runAt === -1 ? null : process.argv[runAt + 1];
const mode: 'window' | 'cli' | 'guard' = script === null ? 'window' : path.resolve(script) === CLI_SCRIPT ? 'cli' : path.resolve(script) === GUARD_SCRIPT ? 'guard' : 'window';
if (script !== null && mode === 'window') process.exit(2);

// Z-02: release builds refuse debugging switches and never open DevTools; test variables are dropped
const packageMeta = JSON.parse(nfs.readFileSync(path.join(app.getAppPath(), 'package.json'), 'utf8')) as { claudebuddyDebuggable?: unknown };
const allowDebug = debuggable(app.isPackaged, packageMeta);
removeTestEnvironment(process.env, allowDebug);
if (!allowDebug && debugSwitchesIn(s => app.commandLine.hasSwitch(s)).length) app.exit(1);
if (!allowDebug) app.on('web-contents-created', (_e, wc) => { wc.on('devtools-opened', () => wc.closeDevTools()); });
const sandbox = process.env.CLAUDEBUDDY_SANDBOX ?? null;
const testMode = !!sandbox && !!process.env.CLAUDEBUDDY_ENDPOINTS;
if (sandbox) app.setPath('userData', path.join(sandbox, 'electron-user-data', mode));
if (process.platform === 'darwin') app.commandLine.appendSwitch('use-mock-keychain');
app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns');

const resourcesDir = app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), 'resources');
const record = (file: string, line: string) => { if (sandbox) nfs.appendFileSync(path.join(sandbox, file), `${line}\n`); };
const host = (): RuntimeHost => ({
  exe: process.execPath, appPath: app.isPackaged ? null : app.getAppPath(), distDir: __dirname, resourcesDir,
  notify: (title, body) => {
    if (sandbox) { record('notifications.log', `${title}｜${body}`); return; }
    if (Notification.isSupported()) new Notification({ title, body, silent: false }).show();
  },
  openUrl: async url => { if (sandbox) record('opened.log', url); else await shell.openExternal(url); },
  // Test runs may pin the languages (CLAUDEBUDDY_LANGS=browser,…;system) so screenshots do not depend on this computer
  langs: () => (sandbox && process.env.CLAUDEBUDDY_LANGS
    ? { browser: process.env.CLAUDEBUDDY_LANGS.split(';')[0].split(','), system: process.env.CLAUDEBUDDY_LANGS.split(';')[1] ?? 'en-US' }
    : { browser: app.getPreferredSystemLanguages(), system: app.getSystemLocale() }),
});

if (mode === 'cli') {
  if (process.platform === 'darwin') app.dock?.hide();
  app.on('window-all-closed', () => undefined);
  const argv = process.argv.slice(runAt + 2);
  app.whenReady().then(async () => {
    const rt = createRuntime(host());
    const code = await runCli(argv, rt.engine, { out: t => process.stdout.write(`${t}\n`), openUrl: host().openUrl });
    app.exit(code);
  }).catch(e => { process.stderr.write(`${String(e)}\n`); app.exit(1); });
} else if (mode === 'guard') {
  if (process.platform === 'darwin') app.dock?.hide();
  app.on('window-all-closed', () => undefined);
  app.whenReady().then(() => {
    const rt = createRuntime(host());
    if (otherGuardAlive(rt.store.guard().pid, process.pid)) { app.exit(0); return; }
    startGuard(rt.engine, rt.platform);
    rt.log('guard started');
  }).catch(() => app.exit(1));
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let win: BrowserWindow | null = null;
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => main(() => win, w => { win = w; })).catch(e => { console.error(String(e)); app.quit(); });
}

async function main(getWin: () => BrowserWindow | null, setWin: (w: BrowserWindow | null) => void): Promise<void> {
  const rt = createRuntime(host());
  installSkill(resourcesDir, rt.skillDir);
  const emit = ((event, payload) => sendEvent(getWin(), event, payload)) as Parameters<typeof createServices>[0]['emit'];
  const bundled = validateRemote(nfs.readFileSync(path.join(__dirname, '..', 'remote', 'config.json'), 'utf8'));
  if (!bundled) throw new Error('remote/config.json is broken');
  const listOf = (v: string | undefined) => { try { const a = JSON.parse(v ?? ''); return Array.isArray(a) ? a.map(String) : null; } catch { return null; } };
  const fetchBytes = async (url: string) => {
    const r = await net.fetch(url, { headers: { Accept: 'application/octet-stream' } });
    if (!r.ok) throw new Error(String(r.status));
    return new Uint8Array(await r.arrayBuffer());
  };
  const updates = createUpdates({
    fs: rt.platform.fs, store: rt.store, version: app.getVersion(), os, bundled, emit, now: () => Date.now(), log: rt.log,
    // Test builds only (drive build, debuggable): the signed config may come from another place, e.g. a file on this
    // computer while the release repository is not public yet. Release builds drop the variable (main/hardening.ts)
    remoteUrls: (allowDebug && listOf(process.env.CLAUDEBUDDY_REMOTE_URLS)) || REMOTE_CONFIG_URLS,
    publicKey: (testMode && process.env.CLAUDEBUDDY_REMOTE_KEY) || REMOTE_CONFIG_PUBLIC_KEY,
    fetchText: async (url, timeoutMs) => {
      if (url.startsWith('file:')) return nfs.readFileSync(fileURLToPath(url), 'utf8');
      const a = await httpGet(url, { timeoutMs, headers: { 'cache-control': 'no-cache' } });
      if (!a.ok) throw new Error(String(a.status));
      return a.text;
    },
    fetchBytes,
    fetchRange: async (url, start, end) => {
      const r = await net.fetch(url, { headers: { Accept: 'application/octet-stream', Range: `bytes=${start}-${end}` } });
      if (r.status !== 206) throw new Error(String(r.status));
      const total = Number(/\/(\d+)$/.exec(r.headers.get('content-range') ?? '')?.[1]);
      if (!Number.isSafeInteger(total) || total <= 0) throw new Error('No Content-Range');
      return { data: new Uint8Array(await r.arrayBuffer()), total };
    },
    runInstaller: async file => {
      if (sandbox) { record('opened.log', file); return; }
      const error = await shell.openPath(file);
      if (error) throw new Error(error);
      if (os === 'win') app.quit();
    },
  });

  const browser = createRightBrowser(() => electronViewHost(getWin()!, { loopbackHttp: testMode, ...(testMode ? { fixedScreenWidth: 1920 } : {}) }), s => emit('browser', s), url => pageUrlAllowed(url, testMode));
  // C-01: the community codes from the signed config; the last ones fetched are kept for an offline start
  const qrCache = path.join(rt.platform.buddyDir, 'community');
  const communityQr = async () => {
    const out: { wechatQr: string | null; xhsQr: string | null } = { wechatQr: null, xhsQr: null };
    const { wechatQrUrl, xhsQrUrl } = updates.remote().community;
    for (const [key, url] of [['wechatQr', wechatQrUrl], ['xhsQr', xhsQrUrl]] as const) {
      const file = path.join(qrCache, `${key}.txt`);
      if (url) {
        try {
          const data = await Promise.race([fetchBytes(url), new Promise<never>((_, no) => setTimeout(() => no(new Error('slow')), 3000))]);
          out[key] = `data:image/png;base64,${Buffer.from(data).toString('base64')}`;
          rt.platform.fs.writeText(file, out[key]!);
          continue;
        } catch { /* offline: the last one */ }
      }
      out[key] = rt.platform.fs.readText(file);
    }
    return out;
  };
  const services = createServices({
    engine: rt.engine, updates, browser, fs: rt.platform.fs, version: app.getVersion(), os, emit, notify: host().notify, now: () => Date.now(),
    loginItem: {
      get: () => (sandbox ? nfs.existsSync(path.join(sandbox, 'login-item')) : app.getLoginItemSettings().openAtLogin),
      set: on => { if (sandbox) { if (on) nfs.writeFileSync(path.join(sandbox, 'login-item'), '1'); else nfs.rmSync(path.join(sandbox, 'login-item'), { force: true }); } else app.setLoginItemSettings({ openAtLogin: on }); },
    },
    loggedIn: async () => (await session.fromPartition(BROWSER_PARTITION).cookies.get({ domain: 'shop.humanslive.ai' })).length > 0,
    clearBrowserData: () => session.fromPartition(BROWSER_PARTITION).clearStorageData(),
    downloadsDir: sandbox ? path.join(sandbox, 'downloads') : app.getPath('downloads'),
    communityQr,
  });

  let started = false;
  const network = new NetworkGate(
    () => checkInternet(net.fetch as unknown as typeof fetch, (testMode && listOf(process.env.CLAUDEBUDDY_NETWORK_URLS)) || ['https://www.baidu.com/', 'https://www.apple.com/library/test/success.html']),
    state => {
      emit('network', state);
      if (state === 'online' && !started) { started = true; void updates.refresh().catch(() => undefined); }
    },
    () => net.isOnline(),
  );
  const free = new Set<string>([...VERSION_FREE_CHANNELS, ...NETWORK_READ_CHANNELS]);
  registerIpc({
    ...services.handlers,
    'network:check': async () => ({ ok: await network.check() }),
    'app:quit': () => app.quit(),
  }, async channel => {
    if (!(await network.allows(channel))) return false;
    // U-03: a forced upgrade (or no signed answer yet) locks the window only; the guard never asks
    return free.has(channel) || (await updates.allowed()) || 'version-required';
  }, rt.log);

  const win = createMainWindow(os, { offscreen: testMode, devTools: allowDebug, dark: nativeTheme.shouldUseDarkColors });
  setWin(win);
  win.on('closed', () => setWin(null));
  const checkVersion = () => { void updates.refresh().catch(() => undefined); };
  const versionPoll = setInterval(checkVersion, 60_000);
  win.on('focus', checkVersion);
  powerMonitor.on('resume', checkVersion);
  // The guard writes guard.json; a change there (Claude closed, let through) redraws the protect page
  let lastGuard = '';
  const guardPoll = setInterval(() => {
    const g = JSON.stringify(rt.store.guard().blocked);
    if (g !== lastGuard) { lastGuard = g; void rt.engine.protectPage().then(pg => emit('protect', pg)).catch(() => undefined); }
  }, 2000);
  app.on('before-quit', () => { browser.close(); clearInterval(versionPoll); clearInterval(guardPoll); });
}
