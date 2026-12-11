// Windows (G-01, X-01, F-01, L-02). Everything through the injected runner. Admin steps go through one UAC prompt
// (Start-Process -Verb RunAs); input boxes are PowerShell dialogs whose answer comes back on stdout.
import * as path from 'node:path';
import { pickPipe } from '../core/clash';
import { WINDOWS_ZONES } from '../core/geo';
import { isClaudeProcess } from '../core/guard';
import type { FileSystem } from '../core/types';
import { spawnDetached } from './run';
import type { GuardLaunch, Platform, Runner } from './types';

export const GUARD_TASK = 'ClaudeBuddy Guard';
export const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
export const CLASH_RUN_VALUE = 'Clash Party';
const PS = 'powershell.exe';
const PS_ARGS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command'];
/** Input boxes cannot use -NonInteractive (no dialog may be shown in that mode) */
const PS_PROMPT_ARGS = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command'];

/** '…' for PowerShell */
export const psString = (s: string) => `'${s.replace(/'/g, "''")}'`;

export interface WinDeps {
  home: string;
  fs: FileSystem;
  run: Runner;
  netguardScript: string;
  ownPid: number;
  localAppData: string;
  appData: string;
  programFiles: string;
  /** \\.\pipe\ listing */
  pipes(): string[];
  /** Windows user name (the controller pipe carries it) */
  user: string;
  /** %SystemRoot% (curl.exe is in System32) */
  systemRoot?: string;
  sleep?: (ms: number) => Promise<void>;
  detach?: typeof spawnDetached;
}

/** tasklist /fo csv /nh → pid and image name */
export function parseTasklist(csv: string): { pid: number; command: string }[] {
  return csv.split(/\r?\n/).map(l => /^"([^"]+)","(\d+)"/.exec(l)).filter((m): m is RegExpExecArray => !!m)
    .map(m => ({ pid: Number(m[2]), command: m[1] }));
}

export function createWin(d: WinDeps): Platform {
  const sleep = d.sleep ?? (ms => new Promise(r => setTimeout(r, ms)));
  const ps = (script: string, timeoutMs = 60_000) => d.run(PS, [...PS_ARGS, script], { timeoutMs });
  /** A PowerShell script behind one UAC prompt; false when refused or failed */
  const elevated = async (script: string) => {
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    const r = await ps(`try { $p = Start-Process powershell.exe -Verb RunAs -Wait -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','${encoded}'; exit $p.ExitCode } catch { exit 1 }`, 10 * 60_000);
    return r.code === 0;
  };
  const clashExe = () => [path.join(d.programFiles, 'Clash Party', 'Clash Party.exe'), path.join(d.localAppData, 'Programs', 'Clash Party', 'Clash Party.exe')]
    .find(f => d.fs.exists(f)) ?? null;
  const running = async () => /Clash Party\.exe/i.test((await d.run('tasklist.exe', ['/fo', 'csv', '/nh', '/fi', 'IMAGENAME eq Clash Party.exe'])).stdout);
  const netguard = (cmd: string) => `& ${psString(d.netguardScript)} ${cmd}; exit $LASTEXITCODE`;

  return {
    os: 'win', home: d.home, fs: d.fs,
    buddyDir: path.join(d.home, '.claudebuddy'),
    clashData: path.join(d.appData, 'mihomo-party'),

    async claudeProcesses() {
      const r = await d.run('tasklist.exe', ['/fo', 'csv', '/nh']);
      return parseTasklist(r.stdout).filter(p => p.pid !== d.ownPid && isClaudeProcess(p.command, 'win'));
    },
    async killProcesses(pids) { for (const pid of pids) await d.run('taskkill.exe', ['/F', '/T', '/PID', String(pid)]); },
    async pauseProcesses() { /* Windows has no SIGSTOP; the firewall rules keep a starting Claude in */ },

    systemCurl: () => path.join(d.systemRoot ?? 'C:\\Windows', 'System32', 'curl.exe'),
    startDetached: (exe, args, logFile) => (d.detach ?? spawnDetached)(exe, args, logFile),
    async netguardCovers(program) {
      const r = await ps(`if (Get-NetFirewallRule -Group 'claude-netguard' -ErrorAction SilentlyContinue | Where-Object { $_.Enabled -eq 'True' -and $_.Action -eq 'Block' } | Get-NetFirewallApplicationFilter | Where-Object { $_.Program -eq ${psString(program)} }) { exit 0 } else { exit 1 }`);
      return r.code === 0;
    },

    clashInstalled: () => clashExe() !== null,
    clashRunning: running,
    async openClash() { const exe = clashExe(); if (exe) await ps(`Start-Process -FilePath ${psString(exe)}`); },
    async quitClash() {
      await ps(`Get-Process 'Clash Party','mihomo','mihomo-alpha' -ErrorAction SilentlyContinue | Stop-Process -Force`);
      for (let i = 0; i < 20; i++) { if (!(await running())) return true; await sleep(500); }
      return false;
    },
    controller() {
      const name = pickPipe(d.pipes(), d.user);
      return name ? `\\\\.\\pipe\\${name}` : null;
    },

    systemZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    async setZone(zone) {
      const id = WINDOWS_ZONES[zone];
      return id ? elevated(`tzutil.exe /s ${psString(id)}; exit $LASTEXITCODE`) : false;
    },
    async systemDns() {
      const r = await ps('Get-DnsClientServerAddress -AddressFamily IPv4 | ForEach-Object { $_.ServerAddresses }');
      return [...new Set(r.stdout.split(/\r?\n/).map(s => s.trim()).filter(s => /^\d+\.\d+\.\d+\.\d+$/.test(s)))];
    },

    async prompt(title, message, hidden) {
      // A WinForms box of our own: Get-Credential falls back to asking on the console when stdin is not a terminal,
      // which is how it runs here (found on My Windows), and InputBox cannot hide what is typed
      const script = [
        'Add-Type -AssemblyName System.Windows.Forms, System.Drawing',
        '$f = New-Object Windows.Forms.Form; $f.Text = ' + psString(title) + '; $f.Width = 460; $f.Height = 190; $f.TopMost = $true',
        "$f.StartPosition = 'CenterScreen'; $f.FormBorderStyle = 'FixedDialog'; $f.MaximizeBox = $false; $f.MinimizeBox = $false",
        '$l = New-Object Windows.Forms.Label; $l.Text = ' + psString(message) + '; $l.Left = 16; $l.Top = 14; $l.Width = 410; $l.Height = 40',
        `$t = New-Object Windows.Forms.TextBox; $t.Left = 16; $t.Top = 60; $t.Width = 410; $t.UseSystemPasswordChar = $${hidden ? 'true' : 'false'}`,
        "$ok = New-Object Windows.Forms.Button; $ok.Text = '继续'; $ok.Left = 250; $ok.Top = 100; $ok.DialogResult = 'OK'",
        "$no = New-Object Windows.Forms.Button; $no.Text = '取消'; $no.Left = 340; $no.Top = 100; $no.DialogResult = 'Cancel'",
        '$f.Controls.AddRange(@($l, $t, $ok, $no)); $f.AcceptButton = $ok; $f.CancelButton = $no',
        // Started with windowsHide, so Windows hides the first window this process shows (the box itself, found on My
        // Windows): shown once more by hand
        "Add-Type -Name Win -Namespace ClaudeBuddy -MemberDefinition '[DllImport(\"user32.dll\")] public static extern bool ShowWindow(System.IntPtr h, int c);'",
        '$f.Add_Shown({ [void][ClaudeBuddy.Win]::ShowWindow($f.Handle, 5); $f.Activate(); $t.Focus() })',
        "if ($f.ShowDialog() -eq 'OK' -and $t.Text) { [Console]::OutputEncoding = [Text.Encoding]::UTF8; [Console]::Out.Write($t.Text) } else { exit 1 }",
      ].join('\n');
      const r = await d.run(PS, [...PS_PROMPT_ARGS, script], { timeoutMs: 10 * 60_000 });
      return r.code === 0 && r.stdout ? r.stdout : null;
    },

    luluReady: async () => true,
    netguardStatus: async () => (await ps(netguard('status'))).code === 0,
    netguardInstall: () => elevated(netguard('install')),
    netguardUninstall: () => elevated(netguard('uninstall')),

    guardInstalled: async () => (await d.run('schtasks.exe', ['/Query', '/TN', GUARD_TASK])).code === 0,
    async installGuard(launch: GuardLaunch) {
      const q = (s: string) => `"${s}"`;
      const command = [q(launch.exe), ...(launch.appPath ? [q(launch.appPath)] : []), '--run-script', q(launch.script)].join(' ');
      await d.run('schtasks.exe', ['/Create', '/F', '/TN', GUARD_TASK, '/SC', 'ONLOGON', '/RL', 'LIMITED', '/TR', command]);
      await d.run('schtasks.exe', ['/Run', '/TN', GUARD_TASK]);
    },
    async removeGuard() {
      await d.run('schtasks.exe', ['/End', '/TN', GUARD_TASK]);
      await d.run('schtasks.exe', ['/Delete', '/F', '/TN', GUARD_TASK]);
    },

    clashAutostart: async () => (await d.run('reg.exe', ['query', RUN_KEY, '/v', CLASH_RUN_VALUE])).code === 0,
    async setClashAutostart(on) {
      const exe = clashExe();
      if (on && exe) await d.run('reg.exe', ['add', RUN_KEY, '/v', CLASH_RUN_VALUE, '/d', `"${exe}"`, '/f']);
      if (!on) await d.run('reg.exe', ['delete', RUN_KEY, '/v', CLASH_RUN_VALUE, '/f']);
    },
  };
}
