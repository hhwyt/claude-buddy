// L2: the Mac and Windows commands against a fake runner (nothing runs on this computer).
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { appleString, createMac, GUARD_LABEL, plist } from '../../electron/platform/mac';
import { nodeFs } from '../../electron/platform/node-fs';
import { createWin, GUARD_TASK, parseTasklist, psString } from '../../electron/platform/win';
import type { RunResult, Runner } from '../../electron/platform/types';

let home: string;
beforeEach(() => { home = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-plat-')); });
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

function fakeRunner(answers: (cmd: string, args: string[], input?: string) => Partial<RunResult> | undefined) {
  const calls: { cmd: string; args: string[]; input?: string }[] = [];
  const run: Runner = async (cmd, args, opts) => { calls.push({ cmd, args, input: opts?.input }); return { code: 0, stdout: '', stderr: '', ...(answers(cmd, args, opts?.input) ?? {}) }; };
  return { run, calls };
}

describe('mac', () => {
  const mac = (answers: Parameters<typeof fakeRunner>[0], extra: Partial<Parameters<typeof createMac>[0]> = {}) => {
    const f = fakeRunner(answers);
    return { ...f, p: createMac({ home, fs: nodeFs, run: f.run, netguardScript: '/App/Contents/Resources/netguard/claude-netguard', uid: 502, ownPid: 1, sleep: async () => undefined, ...extra }) };
  };

  it('G-02 finds Claude processes (desktop, helpers, Claude Code), never ClaudeBuddy or itself', async () => {
    const { p } = mac(cmd => cmd === '/bin/ps' ? { stdout: [
      '  1 /Applications/Claude.app/Contents/MacOS/Claude', ' 20 /Applications/Claude.app/Contents/Frameworks/Claude Helper.app/Contents/MacOS/Claude Helper',
      ' 30 /Users/u/.local/share/claude/versions/2.1.0/claude', ' 40 /Applications/ClaudeBuddy.app/Contents/MacOS/ClaudeBuddy', ' 50 /bin/zsh', 'garbage'].join('\n') } : undefined);
    expect((await p.claudeProcesses()).map(x => x.pid)).toEqual([20, 30]);
    await p.killProcesses([999999]);
    await p.pauseProcesses([999999], true);
  });

  it('G-01 the guard is a LaunchAgent kept alive, loaded for this user; removed again on restore', async () => {
    const { p, calls } = mac(() => undefined);
    expect(await p.guardInstalled()).toBe(false);
    await p.installGuard({ exe: '/A/ClaudeBuddy', appPath: null, script: '/A/app.asar/dist/main/guard-daemon.js' });
    const file = path.join(home, 'Library', 'LaunchAgents', `${GUARD_LABEL}.plist`);
    const text = fs.readFileSync(file, 'utf8');
    expect(text).toContain('<string>--run-script</string>');
    expect(text).toContain('<key>KeepAlive</key><true/>');
    expect(await p.guardInstalled()).toBe(true);
    expect(calls.map(c => `${c.cmd} ${c.args.join(' ')}`)).toContain(`/bin/launchctl bootstrap gui/502 ${file}`);
    await p.removeGuard();
    expect(fs.existsSync(file)).toBe(false);
    expect(plist('x', ['a&b'], false)).toContain('<string>a&amp;b</string>');
  });

  it('L-02 secrets come from a hidden dialog on stdin, never as an argument', async () => {
    const { p, calls } = mac((cmd, args, input) => (cmd === '/usr/bin/osascript' && input ? { stdout: 'tok_123\n' } : undefined));
    expect(await p.prompt('ClaudeBuddy', '令牌 "x"', true)).toBe('tok_123');
    expect(calls[0].args).toEqual(['-']);
    expect(calls[0].input).toContain('with hidden answer');
    expect(calls[0].input).toContain('令牌 \\"x\\"');
    const cancelled = mac(() => ({ code: 1 }));
    expect(await cancelled.p.prompt('t', 'm', false)).toBeNull();
    expect(cancelled.calls[0].input).not.toContain('hidden');
    expect(appleString('a\\b')).toBe('"a\\\\b"');
  });

  it('F-01 time zone and firewall rules go behind the system password box', async () => {
    const { p, calls } = mac(() => undefined);
    expect(await p.setZone("America/Los_Angeles")).toBe(true);
    expect(calls[0].args[1]).toBe(`do shell script "/usr/sbin/systemsetup -settimezone 'America/Los_Angeles'" with administrator privileges`);
    expect(await p.netguardInstall()).toBe(true);
    expect(calls[1].args[1]).toContain("'/App/Contents/Resources/netguard/claude-netguard' install");
    expect(await p.netguardUninstall()).toBe(true);
    expect(await p.netguardStatus()).toBe(true);
    const refused = mac(() => ({ code: 1 }));
    expect(await refused.p.setZone('America/New_York')).toBe(false);
  });

  it('X-01 LuLu must be 4+ with its network extension active', async () => {
    const lulu = path.join(home, 'LuLu.app');
    const { p } = mac(() => undefined);
    expect(await p.luluReady()).toBe(false);
    const ready = mac(cmd => cmd === '/usr/bin/plutil' ? { stdout: '4.1.0\n' } : cmd === '/usr/bin/systemextensionsctl' ? { stdout: 'x\tcom.objective-see.lulu.extension (4.1.0)\t[activated enabled]' } : undefined,
      { fs: { ...nodeFs, exists: f => f === '/Applications/LuLu.app' || nodeFs.exists(f) } });
    expect(await ready.p.luluReady()).toBe(true);
    const old = mac(cmd => cmd === '/usr/bin/plutil' ? { stdout: '3.1\n' } : undefined, { fs: { ...nodeFs, exists: f => f === '/Applications/LuLu.app' || nodeFs.exists(f) } });
    expect(await old.p.luluReady()).toBe(false);
    expect(lulu).toBeTruthy();
  });

  it('T-02 Clash Party: running, opening, quitting, the controller socket of this user, DNS servers', async () => {
    let running = true;
    const { p } = mac((cmd, args) => {
      if (cmd === '/usr/bin/pgrep') return { code: running ? 0 : 1 };
      if (cmd === '/usr/bin/osascript' && args[1] === 'quit app "Clash Party"') { running = false; return {}; }
      if (cmd === '/usr/sbin/scutil') return { stdout: 'DNS configuration\nresolver #1\n  nameserver[0] : 223.5.5.5\n  nameserver[1] : 8.8.8.8\nresolver #2\n  nameserver[0] : 223.5.5.5\nDNS configuration (for scoped queries)\n  nameserver[0] : 1.1.1.1\n' };
      return undefined;
    }, { socketDir: home });
    fs.writeFileSync(path.join(home, 'mihomo-party-501-1.sock'), '');
    fs.writeFileSync(path.join(home, 'mihomo-party-502-7.sock'), '');
    expect(p.controller()).toBe(path.join(home, 'mihomo-party-502-7.sock'));
    expect(await p.clashRunning()).toBe(true);
    expect(await p.quitClash()).toBe(true);
    expect(await p.quitClash()).toBe(true);
    await p.openClash();
    expect(await p.systemDns()).toEqual(['223.5.5.5', '8.8.8.8']);
    expect(p.clashInstalled()).toBe(fs.existsSync('/Applications/Clash Party.app'));
    expect(typeof p.systemZone()).toBe('string');
    const stuck = mac(cmd => (cmd === '/usr/bin/pgrep' ? { code: 0 } : undefined));
    expect(await stuck.p.quitClash()).toBe(false);
    const none = mac(() => undefined, { socketDir: path.join(home, 'nothing') });
    expect(none.p.controller()).toBeNull();
  });

  it('L-06 the fake Claude App: the system curl, started detached; never covered by netguard on the Mac', async () => {
    const started: unknown[] = [];
    const { p } = mac(() => undefined, { detach: async (...a) => { started.push(a); return 42; } });
    expect(p.systemCurl()).toBe('/usr/bin/curl');
    expect(await p.startDetached('/h/.claudebuddy/fake-claude/claude', ['-sS'], '/h/log')).toBe(42);
    expect(started).toEqual([['/h/.claudebuddy/fake-claude/claude', ['-sS'], '/h/log']]);
    expect(await p.netguardCovers('/h/.claudebuddy/fake-claude/claude')).toBe(false);
  });

  it('E-02 Clash Party at login: a LaunchAgent that opens it in the background, next login only', async () => {
    const { p, calls } = mac(() => undefined);
    await p.setClashAutostart(true);
    expect(await p.clashAutostart()).toBe(true);
    expect(calls).toEqual([]);
    await p.setClashAutostart(false);
    expect(await p.clashAutostart()).toBe(false);
  });
});

describe('windows', () => {
  const win = (answers: Parameters<typeof fakeRunner>[0], pipes: string[] = []) => {
    const f = fakeRunner(answers);
    return { ...f, p: createWin({ home, fs: nodeFs, run: f.run, netguardScript: 'C:\\App\\resources\\netguard\\claude-netguard.ps1', ownPid: 1,
      localAppData: path.join(home, 'Local'), appData: path.join(home, 'Roaming'), programFiles: path.join(home, 'PF'), pipes: () => pipes, user: 'hwy', sleep: async () => undefined }) };
  };

  it('G-02 tasklist: Claude desktop and Claude Code are claude.exe; ClaudeBuddy is not', async () => {
    expect(parseTasklist('"claude.exe","12","Console","1","100 K"\r\n"ClaudeBuddy.exe","13","Console","1","1 K"\r\nnoise')).toEqual([{ pid: 12, command: 'claude.exe' }, { pid: 13, command: 'ClaudeBuddy.exe' }]);
    const { p, calls } = win(cmd => (cmd === 'tasklist.exe' ? { stdout: '"claude.exe","12","x"\r\n"Claude.exe","14","x"\r\n"ClaudeBuddy.exe","13","x"' } : undefined));
    expect((await p.claudeProcesses()).map(x => x.pid)).toEqual([12, 14]);
    await p.killProcesses([12]);
    expect(calls.at(-1)).toMatchObject({ cmd: 'taskkill.exe', args: ['/F', '/T', '/PID', '12'] });
    await p.pauseProcesses([12], true);
  });

  it('L-06 the fake Claude App: System32 curl, started detached; covered once an enabled netguard block rule names it', async () => {
    const { p, calls } = win(cmd => (cmd === 'powershell.exe' ? { code: 0 } : undefined));
    expect(p.systemCurl()).toBe(path.join('C:\\Windows', 'System32', 'curl.exe'));
    expect(await p.netguardCovers("C:\\Users\\o'k\\.claudebuddy\\fake-claude\\claude.exe")).toBe(true);
    const script = calls[0].args.at(-1)!;
    expect(script).toContain("Get-NetFirewallRule -Group 'claude-netguard'");
    expect(script).toContain("$_.Program -eq 'C:\\Users\\o''k\\.claudebuddy\\fake-claude\\claude.exe'");
    const no = win(() => ({ code: 1 }));
    expect(await no.p.netguardCovers('x')).toBe(false);
    const f = fakeRunner(() => undefined);
    const detached = createWin({ home, fs: nodeFs, run: f.run, netguardScript: 'n.ps1', ownPid: 1, localAppData: home, appData: home, programFiles: home, pipes: () => [], user: 'hwy',
      systemRoot: 'D:\\Win', detach: async () => 7 });
    expect(detached.systemCurl()).toBe(path.join('D:\\Win', 'System32', 'curl.exe'));
    expect(await detached.startDetached('a', [], 'b')).toBe(7);
  });

  it('L-06 the bundled netguard.ps1 holds the fake Claude App in without an Anthropic signature', () => {
    const ps1 = fs.readFileSync(path.join(__dirname, '..', '..', 'resources', 'netguard', 'claude-netguard.ps1'), 'utf8');
    expect(ps1).toContain('"$userProfile\\.claudebuddy\\fake-claude"');
    expect(ps1).toMatch(/Where-Object \{ \(Test-FakeClaude \$_\) -or \(Get-AuthenticodeSignature/);
    expect(ps1).toContain("$file.Name -eq 'claude.exe' -and $file.Directory.Name -eq 'fake-claude' -and $file.Directory.Parent.Name -eq '.claudebuddy'");
  });

  it('G-01 the guard is a scheduled task at logon, started now; removed again on restore', async () => {
    const { p, calls } = win(cmd => (cmd === 'schtasks.exe' ? { code: 0 } : undefined));
    await p.installGuard({ exe: 'C:\\P\\ClaudeBuddy.exe', appPath: null, script: 'C:\\P\\resources\\app.asar\\dist\\main\\guard-daemon.js' });
    expect(calls[0].args).toEqual(['/Create', '/F', '/TN', GUARD_TASK, '/SC', 'ONLOGON', '/RL', 'LIMITED', '/TR', '"C:\\P\\ClaudeBuddy.exe" --run-script "C:\\P\\resources\\app.asar\\dist\\main\\guard-daemon.js"']);
    expect(calls[1].args).toEqual(['/Run', '/TN', GUARD_TASK]);
    expect(await p.guardInstalled()).toBe(true);
    await p.removeGuard();
    expect(calls.at(-1)!.args).toEqual(['/Delete', '/F', '/TN', GUARD_TASK]);
  });

  it('F-01 admin steps go through one UAC prompt; the time zone maps to the Windows id', async () => {
    const { p, calls } = win(() => undefined);
    expect(await p.setZone('America/Los_Angeles')).toBe(true);
    const script = calls[0].args.at(-1)!;
    expect(script).toContain('-Verb RunAs');
    const encoded = /'-EncodedCommand','([^']+)'/.exec(script)![1];
    expect(Buffer.from(encoded, 'base64').toString('utf16le')).toContain("tzutil.exe /s 'Pacific Standard Time'");
    expect(await p.setZone('Mars/Base')).toBe(false);
    expect(await p.netguardInstall()).toBe(true);
    expect(await p.netguardUninstall()).toBe(true);
    expect(await p.netguardStatus()).toBe(true);
    expect(await p.luluReady()).toBe(true);
    expect(psString("it's")).toBe("'it''s'");
  });

  it('L-02 input boxes: a credential dialog for secrets, an input box for plain text', async () => {
    const { p, calls } = win(() => ({ stdout: 'secret' }));
    expect(await p.prompt('ClaudeBuddy', '令牌', true)).toBe('secret');
    // our own WinForms box: Get-Credential asks on the console when stdin is not a terminal (found on My Windows)
    expect(calls[0].args.at(-1)).toContain('UseSystemPasswordChar = $true');
    // started hidden, so the first window would stay hidden too (found on My Windows): shown again by hand
    expect(calls[0].args.at(-1)).toContain('[ClaudeBuddy.Win]::ShowWindow($f.Handle, 5)');
    expect(calls[0].args).not.toContain('-NonInteractive');
    expect(await p.prompt('ClaudeBuddy', '订单号', false)).toBe('secret');
    expect(calls[1].args.at(-1)).toContain('UseSystemPasswordChar = $false');
    const cancelled = win(() => ({ code: 1 }));
    expect(await cancelled.p.prompt('t', 'm', true)).toBeNull();
  });

  it('T-02 Clash Party on Windows: install folder, running, quit, the named pipe, DNS', async () => {
    let running = true;
    const exe = path.join(home, 'PF', 'Clash Party', 'Clash Party.exe');
    const { p, calls } = win((cmd, args) => {
      if (cmd === 'tasklist.exe') return { stdout: running ? '"Clash Party.exe","9"' : '' };
      if (cmd === 'powershell.exe' && args.at(-1)!.includes('Stop-Process')) { running = false; return {}; }
      if (cmd === 'powershell.exe' && args.at(-1)!.includes('Get-DnsClientServerAddress')) return { stdout: '223.5.5.5\r\n8.8.8.8\r\nfe80::1\r\n' };
      if (cmd === 'reg.exe' && args[0] === 'query') return { code: 1 };
      return undefined;
    }, ['other', 'MihomoParty\\mihomo-admin-hwy-77']);
    expect(p.clashInstalled()).toBe(false);
    fs.mkdirSync(path.dirname(exe), { recursive: true });
    fs.writeFileSync(exe, '');
    expect(p.clashInstalled()).toBe(true);
    expect(await p.clashRunning()).toBe(true);
    await p.openClash();
    expect(calls.at(-1)!.args.at(-1)).toContain('Start-Process');
    expect(await p.quitClash()).toBe(true);
    expect(p.controller()).toBe('\\\\.\\pipe\\MihomoParty\\mihomo-admin-hwy-77');
    expect(await p.systemDns()).toEqual(['223.5.5.5', '8.8.8.8']);
    expect(await p.clashAutostart()).toBe(false);
    await p.setClashAutostart(true);
    expect(calls.at(-1)!.args).toEqual(['add', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'Clash Party', '/d', `"${exe}"`, '/f']);
    await p.setClashAutostart(false);
    expect(calls.at(-1)!.args[0]).toBe('delete');
    expect(p.buddyDir).toBe(path.join(home, '.claudebuddy'));
    const stuck = win(cmd => (cmd === 'tasklist.exe' ? { stdout: '"Clash Party.exe","9"' } : undefined));
    expect(await stuck.p.quitClash()).toBe(false);
    expect(win(() => undefined).p.controller()).toBeNull();
  });
});
