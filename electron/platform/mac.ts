// macOS (G-01, X-01, F-01, L-02). Commands only through the injected runner; only /usr/bin and /bin tools, every
// argument passed as an argument (no shell), secrets read from a dialog's stdout, never put on a command line.
import * as path from 'node:path';
import { pickSocket } from '../core/clash';
import { isClaudeProcess } from '../core/guard';
import type { FileSystem } from '../core/types';
import { spawnDetached } from './run';
import type { GuardLaunch, Platform, Runner } from './types';

export const CLASH_APP = '/Applications/Clash Party.app';
export const LULU_APP = '/Applications/LuLu.app';
export const GUARD_LABEL = 'app.claudebuddy.guard';
export const CLASH_AUTOSTART_LABEL = 'app.claudebuddy.clash-party';

/** "…" for AppleScript */
export const appleString = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** A LaunchAgent plist */
export function plist(label: string, args: string[], keepAlive: boolean): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${esc(label)}</string>
  <key>ProgramArguments</key>
  <array>
${args.map(a => `    <string>${esc(a)}</string>`).join('\n')}
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key>${keepAlive ? '<true/>' : '<false/>'}
  <key>ProcessType</key><string>Background</string>
</dict>
</plist>
`;
}

export interface MacDeps {
  home: string;
  fs: FileSystem;
  run: Runner;
  /** resources/netguard/claude-netguard inside the app */
  netguardScript: string;
  uid: number;
  ownPid: number;
  /** Folder holding the controller sockets (/tmp) */
  socketDir?: string;
  sleep?: (ms: number) => Promise<void>;
  detach?: typeof spawnDetached;
}

export function createMac(d: MacDeps): Platform {
  const sleep = d.sleep ?? (ms => new Promise(r => setTimeout(r, ms)));
  const agents = path.join(d.home, 'Library', 'LaunchAgents');
  const guardPlist = path.join(agents, `${GUARD_LABEL}.plist`);
  const clashPlist = path.join(agents, `${CLASH_AUTOSTART_LABEL}.plist`);
  const socketDir = d.socketDir ?? '/tmp';
  const ok = async (cmd: string, args: string[], opts?: Parameters<Runner>[2]) => (await d.run(cmd, args, opts)).code === 0;
  /** One shell command behind the system password box */
  const admin = (shellCommand: string) => ok('/usr/bin/osascript', ['-e', `do shell script ${appleString(shellCommand)} with administrator privileges`], { timeoutMs: 10 * 60_000 });
  const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
  const running = () => ok('/usr/bin/pgrep', ['-f', 'Clash Party.app/Contents/MacOS']);

  return {
    os: 'mac', home: d.home, fs: d.fs,
    buddyDir: path.join(d.home, '.claudebuddy'),
    clashData: path.join(d.home, 'Library', 'Application Support', 'mihomo-party'),

    async claudeProcesses() {
      const r = await d.run('/bin/ps', ['-axo', 'pid=,comm=']);
      return r.stdout.split('\n').map(l => /^\s*(\d+)\s+(.+?)\s*$/.exec(l)).filter((m): m is RegExpExecArray => !!m)
        .map(m => ({ pid: Number(m[1]), command: m[2] })).filter(p => p.pid !== d.ownPid && isClaudeProcess(p.command, 'mac'));
    },
    async killProcesses(pids) { for (const pid of pids) { try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } } },
    async pauseProcesses(pids, paused) { for (const pid of pids) { try { process.kill(pid, paused ? 'SIGSTOP' : 'SIGCONT'); } catch { /* gone */ } } },

    systemCurl: () => '/usr/bin/curl',
    startDetached: (exe, args, logFile) => (d.detach ?? spawnDetached)(exe, args, logFile),
    netguardCovers: async () => false,

    clashInstalled: () => d.fs.exists(CLASH_APP),
    clashRunning: running,
    async openClash() { await d.run('/usr/bin/open', ['-a', 'Clash Party']); },
    async quitClash() {
      if (!(await running())) return true;
      await d.run('/usr/bin/osascript', ['-e', 'quit app "Clash Party"']);
      for (let i = 0; i < 40; i++) { if (!(await running())) return true; await sleep(500); }
      return false;
    },
    controller() {
      const own = d.fs.list(socketDir).filter(n => n.startsWith(`mihomo-party-${d.uid}-`));
      const name = pickSocket(own);
      return name ? path.join(socketDir, name) : null;
    },

    systemZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    setZone: zone => admin(`/usr/sbin/systemsetup -settimezone ${shq(zone)}`),
    async systemDns() {
      const r = await d.run('/usr/sbin/scutil', ['--dns']);
      const head = r.stdout.split(/DNS configuration \(for scoped queries\)/)[0];
      return [...new Set([...head.matchAll(/nameserver\[\d+\]\s*:\s*(\d+\.\d+\.\d+\.\d+)/g)].map(m => m[1]))];
    },

    async prompt(title, message, hidden) {
      const script = `set r to display dialog ${appleString(message)} default answer "" ${hidden ? 'with hidden answer ' : ''}with title ${appleString(title)} buttons {"取消", "继续"} default button "继续" cancel button "取消"\nreturn text returned of r`;
      const r = await d.run('/usr/bin/osascript', ['-'], { input: script, timeoutMs: 10 * 60_000 });
      return r.code === 0 ? r.stdout.replace(/\r?\n$/, '') : null;
    },

    async luluReady() {
      if (!d.fs.exists(LULU_APP)) return false;
      const v = await d.run('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', path.join(LULU_APP, 'Contents', 'Info.plist')]);
      if (Number(v.stdout.trim().split('.')[0]) < 4) return false;
      const ext = await d.run('/usr/bin/systemextensionsctl', ['list']);
      return /com\.objective-see\.lulu\.extension.*\[activated enabled\]/.test(ext.stdout);
    },
    netguardStatus: () => ok(d.netguardScript, ['status'], { timeoutMs: 60_000 }),
    netguardInstall: () => admin(`${shq(d.netguardScript)} install`),
    netguardUninstall: () => admin(`${shq(d.netguardScript)} uninstall`),

    guardInstalled: async () => d.fs.exists(guardPlist),
    async installGuard(launch: GuardLaunch) {
      const args = [launch.exe, ...(launch.appPath ? [launch.appPath] : []), '--run-script', launch.script];
      d.fs.writeText(guardPlist, plist(GUARD_LABEL, args, true), 0o644);
      await d.run('/bin/launchctl', ['bootout', `gui/${d.uid}/${GUARD_LABEL}`]);
      await d.run('/bin/launchctl', ['bootstrap', `gui/${d.uid}`, guardPlist]);
    },
    async removeGuard() {
      await d.run('/bin/launchctl', ['bootout', `gui/${d.uid}/${GUARD_LABEL}`]);
      d.fs.remove(guardPlist);
    },

    clashAutostart: async () => d.fs.exists(clashPlist),
    async setClashAutostart(on) {
      // Takes effect at the next login: loading it now would bring Clash Party's window to the front
      if (on) d.fs.writeText(clashPlist, plist(CLASH_AUTOSTART_LABEL, ['/usr/bin/open', '-g', '-a', 'Clash Party'], false), 0o644);
      else d.fs.remove(clashPlist);
    },
  };
}
