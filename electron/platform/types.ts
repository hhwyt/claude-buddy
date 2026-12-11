// What ClaudeBuddy asks of the operating system. mac.ts and win.ts build the commands; every command goes through an
// injected Runner, so integration tests check the exact commands against a fake runner and never touch the computer.
import type { FileSystem } from '../core/types';

export interface RunResult { code: number; stdout: string; stderr: string }
export type Runner = (cmd: string, args: string[], opts?: { timeoutMs?: number; input?: string }) => Promise<RunResult>;

/** How the background guard is started: this program (with the app folder when not packaged) running its own script */
export interface GuardLaunch { exe: string; appPath: string | null; script: string }

export interface ProcessInfo { pid: number; command: string }

export interface Platform {
  os: 'mac' | 'win';
  home: string;
  /** ~/.claudebuddy (state, keys, logs, the skill) */
  buddyDir: string;
  /** Clash Party's data folder (mihomo-party) */
  clashData: string;
  fs: FileSystem;

  /** All running Claude processes (desktop app, its helpers, Claude Code) */
  claudeProcesses(): Promise<ProcessInfo[]>;
  killProcesses(pids: number[]): Promise<void>;
  /** Mac: SIGSTOP / SIGCONT while a starting Claude is checked; Windows: nothing */
  pauseProcesses(pids: number[], paused: boolean): Promise<void>;

  clashInstalled(): boolean;
  clashRunning(): Promise<boolean>;
  openClash(): Promise<void>;
  /** Quits Clash Party and waits until it is gone; false when it would not quit */
  quitClash(): Promise<boolean>;
  /** The running core's controller (unix socket / named pipe), null when there is none */
  controller(): string | null;

  systemZone(): string;
  /** Changes the system time zone behind the system password box / UAC prompt; false when refused */
  setZone(zone: string): Promise<boolean>;
  systemDns(): Promise<string[]>;

  /** A local input box (L-02); hidden = typed text is not shown. null when cancelled */
  prompt(title: string, message: string, hidden: boolean): Promise<string | null>;

  /** Mac: LuLu 4+ installed with its network extension active; Windows: true */
  luluReady(): Promise<boolean>;
  netguardStatus(): Promise<boolean>;
  netguardInstall(): Promise<boolean>;
  netguardUninstall(): Promise<boolean>;

  guardInstalled(): Promise<boolean>;
  installGuard(launch: GuardLaunch): Promise<void>;
  removeGuard(): Promise<void>;

  /** The fake Claude App (L-06): the system's own curl, copied and started as one */
  systemCurl(): string;
  /** Starts a program that keeps running after ClaudeBuddy exits, output appended to logFile; its pid, null when it did not start */
  startDetached(exe: string, args: string[], logFile: string): Promise<number | null>;
  /** Windows: a netguard firewall rule for this program is in place; Mac: false (LuLu rules go by Anthropic's signature) */
  netguardCovers(program: string): Promise<boolean>;

  /** Clash Party at login, added by ClaudeBuddy only when it was not set up already */
  clashAutostart(): Promise<boolean>;
  setClashAutostart(on: boolean): Promise<void>;
}
