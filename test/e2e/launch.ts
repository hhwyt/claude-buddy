// L4 harness: the real Electron app, sandboxed (CLAUDEBUDDY_SANDBOX: a fresh temp dir, the sandbox platform), every
// outside address pointed at fake servers (test/fakes/world.mjs, config-server.mjs). Nothing on this computer changes.
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { SandboxOs } from '../../electron/platform/sandbox';

export const REPO = path.join(__dirname, '..', '..');
const nativeImport = new Function('u', 'return import(u)') as <T>(u: string) => Promise<T>;
const fake = <T>(name: string) => nativeImport<T>(pathToFileURL(path.join(REPO, 'test', 'fakes', name)).href);

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Launched {
  app: ElectronApplication; page: Page; root: string; world: any; config: any;
  setOs(o: Partial<SandboxOs>): void;
  osState(): SandboxOs;
  file(...parts: string[]): string | null;
  lines(name: string): string[];
  relaunch(env?: Record<string, string>): Promise<Launched>;
  close(): Promise<void>;
}

export interface LaunchOptions {
  os?: Partial<SandboxOs>;
  world?: Record<string, unknown>;
  config?: Record<string, unknown>;
  /** state.json written before the first start */
  state?: Record<string, unknown>;
  seed?: (root: string) => void;
  theme?: 'light' | 'dark';
  env?: Record<string, string>;
}

const write = (f: string, s: string) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };

export async function launch(opts: LaunchOptions = {}, reuse?: { root: string; world: any; config: any }): Promise<Launched> {
  const root = reuse?.root ?? fs.mkdtempSync(path.join(os.tmpdir(), 'claudebuddy-e2e-'));
  const world = reuse?.world ?? await (await fake<any>('world.mjs')).startWorld({ state: opts.world });
  const config = reuse?.config ?? await (await fake<any>('config-server.mjs')).startConfigServer(opts.config ? { config: opts.config } : {});
  if (!reuse) {
    const home = path.join(root, 'home');
    write(path.join(root, 'os.json'), JSON.stringify({ controller: world.socketPath, ...(opts.os ?? {}) }));
    const clash = path.join(home, 'clash-data');
    write(path.join(clash, 'config.yaml'), 'sysProxy:\n  enable: true\nautoSetDNS: false\n');
    write(path.join(clash, 'profile.yaml'), 'current: sub1\nitems:\n  - id: sub1\n    type: remote\n');
    write(path.join(clash, 'work', 'config.yaml'), 'mixed-port: 7890\nmode: rule\ndns:\n  enhanced-mode: fake-ip\nproxies:\n  - name: US-01\n    server: a\nproxy-groups:\n  - name: Proxy\n    type: select\nrules:\n  - MATCH,Proxy\ntun:\n  enable: true\n');
    if (opts.state) write(path.join(home, '.claudebuddy', 'state.json'), JSON.stringify(opts.state));
    opts.seed?.(root);
  }
  const env = {
    ...process.env,
    CLAUDEBUDDY_SANDBOX: root,
    CLAUDEBUDDY_ENDPOINTS: JSON.stringify(world.endpoints),
    CLAUDEBUDDY_REMOTE_URLS: JSON.stringify([config.jsdelivrUrl, config.githubUrl]),
    CLAUDEBUDDY_REMOTE_KEY: config.publicKey,
    CLAUDEBUDDY_NETWORK_URLS: JSON.stringify([world.networkCheck]),
    CLAUDEBUDDY_STUN: '104.28.1.1',
    CLAUDEBUDDY_LANGS: 'en-US;zh-Hans-CN',
    ...(opts.env ?? {}),
  };
  const app = await electron.launch({ args: [REPO, ...(opts.theme === 'dark' ? ['--force-dark-mode'] : [])], env, colorScheme: opts.theme ?? 'light' } as Parameters<typeof electron.launch>[0]);
  const page = await app.firstWindow();
  await page.emulateMedia({ colorScheme: opts.theme ?? 'light', reducedMotion: 'reduce' });
  await page.locator('[data-testid="side"]').waitFor();
  await app.evaluate(({ clipboard }) => clipboard.clear());
  const osFile = path.join(root, 'os.json');
  const self: Launched = {
    app, page, root, world, config,
    setOs: o => fs.writeFileSync(osFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(osFile, 'utf8')), ...o })),
    osState: () => JSON.parse(fs.readFileSync(osFile, 'utf8')),
    file: (...parts) => { try { return fs.readFileSync(path.join(root, ...parts), 'utf8'); } catch { return null; } },
    lines: name => (self.file(name) ?? '').split('\n').filter(Boolean),
    async relaunch(extra) {
      await app.close().catch(() => undefined);
      return launch({ ...opts, env: { ...(opts.env ?? {}), ...(extra ?? {}) } }, { root, world, config });
    },
    async close() {
      await app.close().catch(() => undefined);
      await world.close();
      await config.close();
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
  return self;
}

/** A computer set up with the HumansLive order, as `claude-buddy setup` leaves it, with a check already in */
export function configuredState(over: Record<string, unknown> = {}): Record<string, unknown> {
  const now = Date.now();
  return {
    source: 'token', orderNo: 'DJ0001-01', lockedIp: '203.0.113.10', lockedZone: 'America/Los_Angeles', lockedCountry: 'US', lockedCity: 'Los Angeles',
    lockedType: 'residential', expiresOn: new Date(now + 18 * 86_400_000).toISOString().slice(0, 10), orderStatus: 'active', autoRenew: false,
    orderUrl: 'https://shop.humanslive.ai/orders/DJ0001', renewUrl: 'https://shop.humanslive.ai/me/wallet', tzGate: true, setupDoneAt: now - 86_400_000,
    proxy: null, boughtAt: null, ...over,
  };
}
