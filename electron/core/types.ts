// Types shared by core, main, platform and the CLI. No imports of node or electron here.

/** File access the core needs; real = platform/node-fs.ts, tests = test/helpers/memfs.ts or a temp dir */
export interface FileSystem {
  readText(path: string): string | null;
  /** Writes atomically; creates parent folders (0700). mode defaults to 0600 (Z-01) */
  writeText(path: string, text: string, mode?: number): void;
  appendText(path: string, text: string): void;
  readBytes(path: string): Uint8Array | null;
  writeBytes(path: string, data: Uint8Array, mode?: number): void;
  exists(path: string): boolean;
  remove(path: string): void;
  mkdirp(path: string): void;
  list(dir: string): string[];
  /** Target of a symbolic link, null when path is not a link */
  readLink(path: string): string | null;
  symlink(target: string, path: string): void;
}

/** AES-256-GCM in main/cipher.ts (Z-01) */
export interface Cipher {
  encrypt(text: string): Uint8Array;
  decrypt(data: Uint8Array): string;
}

export type CheckStatus = 'ok' | 'risk' | 'bad' | 'info' | 'wait';

/** What fixes.ts can do (F-01) */
export type FixKind = 'clash' | 'node' | 'dns' | 'tz' | 'netguard';

/** One row of the 15 checks (T-02) */
export interface CheckRow {
  id: CheckId;
  /** Label on the 工具 page */
  label: string;
  value: string;
  status: CheckStatus;
  /** ⓘ text (T-02) */
  tip: string;
  fix?: FixKind;
  /** The 「交给 AI 修复」 hint for this row (T-04) */
  aiHint?: string;
}

export type CheckId =
  | 'direct' | 'cloudflare' | 'claude' | 'clash' | 'group' | 'tz' | 'browserTz' | 'ip30'
  | 'webrtc' | 'dns' | 'dnsMode' | 'clock' | 'browserLang' | 'sysLang' | 'claudeai';

/** Where the locked IP comes from (L-04) */
export type IpSource = 'token' | 'account' | 'guest' | 'own';

/** A residential / fixed proxy as Clash needs it. The password never leaves core except into the override file */
export interface ProxyLine {
  /** IPv4 address (a HumansLive static IP is also the exit IP) or a gateway host name (own lines) */
  server: string;
  port: number;
  protocol: 'socks5' | 'http';
  username: string;
  password: string;
}

/** Signed remote config (remote/config.json, U-01, S-02, M-02, C-01) */
export interface RemoteConfig {
  schema: 1;
  latest: { version: string; notes: string; macUrl: string; winUrl: string; macSha256?: string; winSha256?: string };
  minVersion: string;
  community: { wechatQrUrl: string; xhsQrUrl: string };
  shop: { ip: string; kyc: string; subs: string; renew: string; login: string };
  /** S-02: the 「开始」 prompt. {skillDir} {codexSkills} {claudeSkills} {repo} are filled in by prompts.ts */
  prompts: { setup: string };
}
