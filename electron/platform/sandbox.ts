// The stand-in operating system for tests (CLAUDEBUDDY_SANDBOX=<dir>): nothing on the real computer is read or changed.
// <dir>/os.json says what the fake computer looks like (Clash running, time zone, DNS, Claude processes, answers to
// input boxes, whether a password box is accepted); every action is appended to <dir>/actions.log, and the actions
// change os.json the way the real ones would change the computer (opening Clash makes it run, a time zone change sticks).
import * as path from 'node:path';
import type { FileSystem } from '../core/types';
import type { GuardLaunch, Platform } from './types';

export interface SandboxOs {
  clashInstalled: boolean;
  clashRunning: boolean;
  /** Path of the fake controller (test/fakes/clash-server.mjs) */
  controller: string | null;
  zone: string;
  dns: string[];
  processes: { pid: number; command: string }[];
  /** Answers to the input boxes, in order; null = cancelled */
  prompts: (string | null)[];
  /** Whether a system password box / UAC prompt is accepted */
  adminAccepts: boolean;
  luluReady: boolean;
  netguard: boolean;
  guard: boolean;
  clashAutostart: boolean;
  /** Clash Party will not quit */
  clashStuck?: boolean;
  /** Programs started with startDetached will not start */
  detachFails?: boolean;
}

export const defaultSandboxOs = (): SandboxOs => ({
  clashInstalled: true, clashRunning: true, controller: null, zone: 'America/Los_Angeles', dns: ['8.8.8.8'], processes: [],
  prompts: [], adminAccepts: true, luluReady: true, netguard: false, guard: false, clashAutostart: false,
});

export function sandboxPaths(root: string) {
  const home = path.join(root, 'home');
  return { home, buddyDir: path.join(home, '.claudebuddy'), clashData: path.join(home, 'clash-data'), osFile: path.join(root, 'os.json'), actions: path.join(root, 'actions.log') };
}

export function createSandbox(root: string, fs: FileSystem, os: 'mac' | 'win'): Platform {
  const paths = sandboxPaths(root);
  const read = (): SandboxOs => { try { return { ...defaultSandboxOs(), ...JSON.parse(fs.readText(paths.osFile) ?? '{}') }; } catch { return defaultSandboxOs(); } };
  const change = (fn: (o: SandboxOs) => void) => { const o = read(); fn(o); fs.writeText(paths.osFile, JSON.stringify(o, null, 2)); };
  const act = (what: string) => fs.appendText(paths.actions, `${what}\n`);
  const admin = (what: string, then: (o: SandboxOs) => void) => {
    const accepted = read().adminAccepts;
    act(`admin ${what} ${accepted ? 'accepted' : 'refused'}`);
    if (accepted) change(then);
    return Promise.resolve(accepted);
  };
  return {
    os, home: paths.home, buddyDir: paths.buddyDir, clashData: paths.clashData, fs,
    claudeProcesses: async () => read().processes,
    async killProcesses(pids) { act(`kill ${pids.join(',')}`); change(o => { o.processes = o.processes.filter(p => !pids.includes(p.pid)); }); },
    async pauseProcesses(pids, paused) { act(`${paused ? 'pause' : 'resume'} ${pids.join(',')}`); },
    clashInstalled: () => read().clashInstalled,
    clashRunning: async () => read().clashRunning,
    async openClash() { act('open clash'); change(o => { if (o.clashInstalled) o.clashRunning = true; }); },
    async quitClash() { act('quit clash'); if (read().clashStuck) return false; change(o => { o.clashRunning = false; }); return true; },
    controller: () => (read().clashRunning ? read().controller : null),
    systemZone: () => read().zone,
    setZone: zone => admin(`set zone ${zone}`, o => { o.zone = zone; }),
    systemDns: async () => read().dns,
    async prompt(title, message, hidden) {
      const o = read();
      const answer = o.prompts.length ? o.prompts[0] : null;
      change(x => { x.prompts = x.prompts.slice(1); });
      act(`prompt ${hidden ? 'hidden' : 'plain'} ${message.split('（')[0]}`);
      return answer;
    },
    luluReady: async () => read().luluReady,
    netguardStatus: async () => read().netguard,
    netguardInstall: () => admin('netguard install', o => { o.netguard = true; }),
    netguardUninstall: () => admin('netguard uninstall', o => { o.netguard = false; }),
    guardInstalled: async () => read().guard,
    async installGuard(launch: GuardLaunch) { act(`install guard ${path.basename(launch.script)}`); change(o => { o.guard = true; }); },
    async removeGuard() { act('remove guard'); change(o => { o.guard = false; }); },
    systemCurl: () => path.join(root, 'system-curl'),
    async startDetached(exe, args, logFile) {
      act(`start ${path.basename(exe)} ${args.slice(-3, -1).join(' ')}`);
      if (read().detachFails) return null;
      fs.appendText(logFile, '');
      const pid = 9000 + read().processes.length;
      change(o => { o.processes.push({ pid, command: os === 'win' ? path.basename(exe) : exe }); });
      return pid;
    },
    netguardCovers: async () => read().netguard,
    clashAutostart: async () => read().clashAutostart,
    async setClashAutostart(on) { act(`clash autostart ${on}`); change(o => { o.clashAutostart = on; }); },
  };
}
