// Builds the engine for this computer, shared by the App, `claude-buddy` and the background guard. CLAUDEBUDDY_SANDBOX=<dir>
// swaps the operating system for platform/sandbox.ts and CLAUDEBUDDY_ENDPOINTS points every outside address at fake
// servers (tests only; release builds strip both, main/hardening.ts).
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createMac } from '../platform/mac';
import { nodeFs } from '../platform/node-fs';
import { runCommand } from '../platform/run';
import { createSandbox, sandboxPaths } from '../platform/sandbox';
import type { Platform } from '../platform/types';
import { createWin } from '../platform/win';
import { aesCipher, loadDataKey } from './cipher';
import { createClashControl } from './clash-control';
import { createEngine, REAL_ENDPOINTS, type Endpoints } from './engine';
import { httpGet, socketRequest } from './http';
import { stunAddresses } from './stun';
import { createStore } from './store';
import { hide } from '../core/redact';

export interface RuntimeHost {
  /** The program to start the guard with, and the app folder when not packaged */
  exe: string;
  appPath: string | null;
  /** dist/ (compiled main process) and the folder with bin/, netguard/, skill/ */
  distDir: string;
  resourcesDir: string;
  notify(title: string, body: string): void;
  openUrl(url: string): Promise<void>;
  langs(): { browser: string[]; system: string };
  env?: NodeJS.ProcessEnv;
}

export function parseEndpoints(env: string | undefined): Endpoints {
  if (!env) return REAL_ENDPOINTS;
  try { return { ...REAL_ENDPOINTS, ...JSON.parse(env), viaProxy: false }; } catch { return REAL_ENDPOINTS; }
}

export function platformFor(host: RuntimeHost): Platform {
  const env = host.env ?? process.env;
  const sandbox = env.CLAUDEBUDDY_SANDBOX;
  const kind = process.platform === 'win32' ? 'win' : 'mac';
  if (sandbox) return createSandbox(sandbox, nodeFs, kind);
  const netguard = path.join(host.resourcesDir, 'netguard', kind === 'mac' ? 'claude-netguard' : 'claude-netguard.ps1');
  if (kind === 'mac') return createMac({ home: os.homedir(), fs: nodeFs, run: runCommand, netguardScript: netguard, uid: process.getuid?.() ?? 501, ownPid: process.pid });
  return createWin({
    home: os.homedir(), fs: nodeFs, run: runCommand, netguardScript: netguard, ownPid: process.pid,
    localAppData: env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), appData: env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'),
    programFiles: env.ProgramFiles ?? 'C:\\Program Files', systemRoot: env.SystemRoot,
    user: env.USERNAME ?? os.userInfo().username,
    pipes: () => { try { return fs.readdirSync('\\\\.\\pipe\\'); } catch { return []; } },
  });
}

export function createRuntime(host: RuntimeHost) {
  const env = host.env ?? process.env;
  const platform = platformFor(host);
  const key = loadDataKey(nodeFs, path.join(platform.buddyDir, 'data-key.bin'));
  const store = createStore(nodeFs, platform.buddyDir, aesCipher(key));
  const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, env.CLAUDEBUDDY_SANDBOX ? Math.min(ms, 20) : ms));
  const log = (line: string) => { try { nodeFs.appendText(store.logFile, `${new Date().toISOString()} ${hide(line)}\n`); } catch { /* never fail on logging */ } };
  const skillDir = path.join(platform.buddyDir, 'skill');
  const engine = createEngine({
    platform, store, sleep, log, skillDir,
    clash: createClashControl(() => platform.controller(), socketRequest, sleep),
    http: httpGet,
    stun: env.CLAUDEBUDDY_SANDBOX ? async () => (env.CLAUDEBUDDY_STUN ? env.CLAUDEBUDDY_STUN.split(',') : null) : () => stunAddresses(),
    endpoints: parseEndpoints(env.CLAUDEBUDDY_ENDPOINTS),
    now: () => Date.now(),
    langs: host.langs,
    notify: host.notify,
    openUrl: host.openUrl,
    guardLaunch: { exe: host.exe, appPath: host.appPath, script: path.join(host.distDir, 'main', 'guard-daemon.js') },
  });
  return { platform, store, engine, log, skillDir, sandbox: env.CLAUDEBUDDY_SANDBOX ?? null, sandboxPaths: env.CLAUDEBUDDY_SANDBOX ? sandboxPaths(env.CLAUDEBUDDY_SANDBOX) : null };
}

/** S-04: the skill shipped with the app goes to ~/.claudebuddy/skill, replaced on every start (so an upgrade updates it) */
export function installSkill(resourcesDir: string, skillDir: string): void {
  const from = path.join(resourcesDir, 'skill');
  if (!fs.existsSync(from)) return;
  fs.rmSync(skillDir, { recursive: true, force: true });
  fs.mkdirSync(skillDir, { recursive: true, mode: 0o700 });
  for (const name of fs.readdirSync(from)) fs.copyFileSync(path.join(from, name), path.join(skillDir, name));
}

export type Runtime = ReturnType<typeof createRuntime>;
