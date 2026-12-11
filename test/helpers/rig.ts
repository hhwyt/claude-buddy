// L2 rig: the real engine on the sandbox platform (temp dir) against the fake world (test/fakes/world.mjs).
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createRuntime } from '../../electron/main/runtime';
import { sandboxPaths, type SandboxOs } from '../../electron/platform/sandbox';
import { startWorld } from '../fakes/world.mjs';

export const REPO = path.join(__dirname, '..', '..');

export const WORK = (extra = '') => `mixed-port: 7890
mode: rule
dns:
  enable: true
  enhanced-mode: fake-ip
proxies:
  - name: US-01
    type: ss
    server: a.example
proxy-groups:
  - name: Proxy
    type: select
    proxies:
      - US-01
rules:
  - MATCH,Proxy
tun:
  enable: true
${extra}`;

export interface RigOptions { os?: Partial<SandboxOs>; world?: Record<string, unknown>; state?: Record<string, unknown>; langs?: { browser: string[]; system: string }; stun?: string }

export async function rig(opts: RigOptions = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-rig-'));
  const world = await startWorld({ state: opts.world });
  const p = sandboxPaths(root);
  const write = (f: string, s: string) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
  write(p.osFile, JSON.stringify({ controller: world.socketPath, ...(opts.os ?? {}) }));
  write(path.join(p.clashData, 'config.yaml'), 'sysProxy:\n  enable: true\nautoSetDNS: false\n');
  write(path.join(p.clashData, 'mihomo.yaml'), 'mixed-port: 7890\n');
  write(path.join(p.clashData, 'profile.yaml'), 'current: sub1\nitems:\n  - id: sub1\n    type: remote\n');
  write(path.join(p.clashData, 'work', 'config.yaml'), WORK());
  if (opts.state) write(path.join(p.buddyDir, 'state.json'), JSON.stringify(opts.state));
  const notes: string[] = [];
  const opened: string[] = [];
  const rt = createRuntime({
    exe: '/Applications/ClaudeBuddy.app/Contents/MacOS/ClaudeBuddy', appPath: null, distDir: path.join(REPO, 'dist'), resourcesDir: path.join(REPO, 'resources'),
    notify: (t, b) => notes.push(`${t}｜${b}`), openUrl: async u => { opened.push(u); },
    langs: () => opts.langs ?? { browser: ['en-US'], system: 'en-US' },
    env: { CLAUDEBUDDY_SANDBOX: root, CLAUDEBUDDY_ENDPOINTS: JSON.stringify(world.endpoints), ...(opts.stun === undefined ? { CLAUDEBUDDY_STUN: '104.28.1.1' } : opts.stun ? { CLAUDEBUDDY_STUN: opts.stun } : {}) },
  });
  const osState = (): SandboxOs => JSON.parse(fs.readFileSync(p.osFile, 'utf8'));
  const setOs = (o: Partial<SandboxOs>) => fs.writeFileSync(p.osFile, JSON.stringify({ ...osState(), ...o }));
  const actions = () => (fs.existsSync(p.actions) ? fs.readFileSync(p.actions, 'utf8').trim().split('\n') : []);
  const clash = (...parts: string[]) => fs.readFileSync(path.join(p.clashData, ...parts), 'utf8');
  return {
    root, world, rt, engine: rt.engine, store: rt.store, paths: p, notes, opened, osState, setOs, actions, clash,
    async close() { await world.close(); fs.rmSync(root, { recursive: true, force: true }); },
  };
}

/** A computer already set up with the HumansLive token order (state as claude-buddy setup leaves it) */
export async function boundRig(opts: RigOptions = {}) {
  const r = await rig({ ...opts, os: { prompts: ['DJ0001-01', 'tok_fake_0123456789'], ...(opts.os ?? {}) } });
  const bound = await r.engine.setup({ bind: 'token' });
  return { ...r, bound };
}
