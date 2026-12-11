// Clash Party (mihomo-party) files, as text (no YAML library). The rule that keeps Claude on one IP:
//   proxy  Claude-住宅   the locked IP (SOCKS5 / HTTP), dialed through Claude-第一跳
//   group  Claude-第一跳 url-test over the user's own US nodes; only carries the connection to the locked IP
//   group  Claude        select with exactly two members: Claude-住宅 and REJECT. Nothing else can be picked, so a
//                        broken or switched group means "Claude cannot connect", never "Claude uses another IP"
//   rules  every Claude / Anthropic / Google / payment domain → Claude, ahead of the user's own rules
// Written as a global override (override/claudebuddy.yaml, kept across subscription changes) and, so it takes effect
// without restarting Clash Party (F-02), merged into work/config.yaml and hot-reloaded through the controller.
import type { ProxyLine } from './types';

export const OVERRIDE_ID = 'claudebuddy';
export const PROXY_NAME = 'Claude-住宅';
export const FIRST_HOP = 'Claude-第一跳';
export const GROUP = 'Claude';
/** Overrides from the earlier skills that define the same proxy names; ClaudeBuddy takes over from them */
export const RETIRED_OVERRIDES = ['residential-ip', 'claude-guard'];
const OUR_NAMES = [PROXY_NAME, FIRST_HOP, GROUP];

/** Everything that must leave through the locked IP: Claude, its sign-in, billing and support pages, Google (Gmail
 *  sign-up and 「Continue with Google」 see the same IP), and ipify (the backup exit check, G-02) */
export const LOCKED_DOMAINS = [
  'anthropic.com', 'claude.ai', 'claude.com', 'claudeusercontent.com', 'clau.de',
  'sentry.io', 'intercom.io', 'intercomcdn.com', 'stripe.com', 'stripe.network',
  'google.com', 'gmail.com', 'googleapis.com', 'gstatic.com', 'googleusercontent.com',
  'ipify.org',
];

const q = (s: string) => JSON.stringify(s);

function proxyLines(p: ProxyLine, indent: string): string[] {
  return [
    `${indent}- name: ${PROXY_NAME}`,
    `${indent}  type: ${p.protocol}`,
    `${indent}  server: ${p.server}`,
    `${indent}  port: ${p.port}`,
    `${indent}  username: ${q(p.username)}`,
    `${indent}  password: ${q(p.password)}`,
    ...(p.protocol === 'socks5' ? [`${indent}  udp: true`] : []),
    `${indent}  dialer-proxy: ${FIRST_HOP}`,
  ];
}
function groupLines(indent: string): string[] {
  return [
    `${indent}- name: ${FIRST_HOP}`,
    `${indent}  type: url-test`,
    `${indent}  include-all: true`,
    `${indent}  filter: ${q('(?i)美国|美國|🇺🇸|united ?states|\\bus\\b|usa')}`,
    `${indent}  exclude-filter: ${q('Claude-')}`,
    `${indent}  url: https://www.gstatic.com/generate_204`,
    `${indent}  interval: 300`,
    `${indent}- name: ${GROUP}`,
    `${indent}  type: select`,
    `${indent}  proxies:`,
    `${indent}    - ${PROXY_NAME}`,
    `${indent}    - REJECT`,
  ];
}
const ruleLines = (indent: string) => LOCKED_DOMAINS.map(d => `${indent}- DOMAIN-SUFFIX,${d},${GROUP}`);

/** override/claudebuddy.yaml: rewritten whole every time */
export function overrideYaml(p: ProxyLine): string {
  return [
    '# ClaudeBuddy：由 ClaudeBuddy 生成，重新同步会整份覆盖，不要手改。',
    '+proxies:', ...proxyLines(p, '  '), '',
    '+proxy-groups:', ...groupLines('  '), '',
    '+rules:', ...ruleLines('  '), '',
  ].join('\n');
}

// ---------- override.yaml (the list of overrides) ----------

const entryRe = (id: string) => new RegExp(`^\\s*- id: ${id}\\s*$`, 'm');

/** override.yaml with our entry registered as a global override (unchanged when already there) */
export function registerOverride(index: string | null, now: number): string {
  const text = index ?? 'items: []\n';
  if (entryRe(OVERRIDE_ID).test(text)) return text;
  const entry = [`  - id: ${OVERRIDE_ID}`, '    name: ClaudeBuddy', '    type: local', '    ext: yaml', '    global: true', `    updated: ${now}`].join('\n');
  return `${text.replace(/^items:\s*\[\]\s*$/m, 'items:').replace(/\s*$/, '')}\n${entry}\n`;
}

/** override.yaml without the entries with these ids */
export function removeOverrides(index: string, ids: string[]): string {
  const kept: string[] = [];
  let skipping = false;
  for (const line of index.split('\n')) {
    const id = /^\s*- id: (\S+)\s*$/.exec(line);
    if (id) skipping = ids.includes(id[1]);
    else if (/^\S/.test(line)) skipping = false;
    if (!skipping) kept.push(line);
  }
  const out = kept.join('\n');
  return /^items:\s*$/m.test(out) && !/^\s*- id:/m.test(out) ? out.replace(/^items:\s*$/m, 'items: []') : out;
}

export const hasOverride = (index: string | null, id = OVERRIDE_ID): boolean => !!index && entryRe(id).test(index);

// ---------- work/config.yaml (what the running core reads) ----------

interface Section { start: number; end: number; indent: string }

/** Lines of a top-level list section (`proxies:` …) from its header to the next top-level key */
function section(lines: string[], key: string): Section | null {
  const start = lines.findIndex(l => l === `${key}:` || l.startsWith(`${key}: `));
  if (start < 0) return null;
  let end = start + 1;
  while (end < lines.length && (lines[end] === '' || /^\s/.test(lines[end]) || lines[end].startsWith('-'))) end++;
  while (end > start + 1 && lines[end - 1] === '') end--;
  const first = lines.slice(start + 1, end).find(l => /^\s*- /.test(l));
  return { start, end, indent: first ? /^(\s*)- /.exec(first)![1] : '  ' };
}

/** Splits a section body into list items (each starts with `<indent>- `) */
function items(body: string[], indent: string): string[][] {
  const out: string[][] = [];
  for (const line of body) {
    if (line.startsWith(`${indent}- `)) out.push([line]);
    else if (out.length) out[out.length - 1].push(line);
  }
  return out;
}

const itemName = (item: string[]): string | null => {
  const m = /- (?:\{\s*)?name:\s*("?)([^",}\n]+)\1/.exec(item.join('\n'));
  return m ? m[2].trim() : null;
};

/** work/config.yaml with our proxy, groups and rules at the front (earlier copies replaced); null when the file does
 *  not have the three sections */
export function mergeIntoWork(work: string, p: ProxyLine | null): string | null {
  let lines = work.replace(/\r\n/g, '\n').split('\n');
  for (const [key, ours] of [
    ['proxies', (i: string) => (p ? proxyLines(p, i) : [])],
    ['proxy-groups', (i: string) => (p ? groupLines(i) : [])],
    ['rules', (i: string) => (p ? ruleLines(i) : [])],
  ] as const) {
    const s = section(lines, key);
    if (!s) return null;
    const header = lines[s.start].replace(/\s*\[\]\s*$/, '');
    const body = items(lines.slice(s.start + 1, s.end), s.indent).filter(item => {
      if (key === 'rules') return !new RegExp(`,(${GROUP}|${PROXY_NAME})(,no-resolve)?\\s*$`).test(item[0]);
      const name = itemName(item);
      return !name || !OUR_NAMES.includes(name);
    }).flat();
    const next = [header, ...ours(s.indent), ...body];
    if (next.length === 1) next[0] = `${key}: []`;
    lines = [...lines.slice(0, s.start), ...next, ...lines.slice(s.end)];
  }
  return lines.join('\n');
}

// ---------- reading settings ----------

/** A top-level scalar (`mixed-port: 7890`) */
export function topScalar(yaml: string | null, key: string): string | null {
  const m = new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:\\s*(.*?)\\s*$`, 'm').exec(yaml ?? '');
  if (!m) return null;
  return m[1].replace(/\s+#.*$/, '').replace(/^["']|["']$/g, '');
}

/** A scalar one level down (`tun:` → `  enable: true`) */
export function nestedScalar(yaml: string | null, parent: string, key: string): string | null {
  const lines = (yaml ?? '').split('\n');
  const start = lines.findIndex(l => l === `${parent}:` || l.startsWith(`${parent}: `));
  if (start < 0) return null;
  for (let i = start + 1; i < lines.length && /^\s/.test(lines[i]); i++) {
    const m = new RegExp(`^\\s+${key}:\\s*(.*?)\\s*$`).exec(lines[i]);
    if (m) return m[1].replace(/^["']|["']$/g, '');
  }
  return null;
}

export function mixedPort(yaml: string | null): number {
  const n = Number(topScalar(yaml, 'mixed-port'));
  return Number.isInteger(n) && n > 0 ? n : 7890;
}

/** config.yaml (Clash Party's own settings) with one top-level scalar set, or removed when value is null */
export function setTopScalar(yaml: string, key: string, value: string | null): string {
  const re = new RegExp(`^${key}:.*$\\n?`, 'm');
  if (value === null) return yaml.replace(re, '');
  return re.test(yaml) ? yaml.replace(new RegExp(`^${key}:.*$`, 'm'), `${key}: ${value}`) : `${yaml.replace(/\s*$/, '')}\n${key}: ${value}\n`;
}

/** config.yaml with a scalar one level down set (`sysProxy:` → `  enable: true`); the parent is added when missing */
export function setNestedScalar(yaml: string, parent: string, key: string, value: string): string {
  const lines = yaml.replace(/\s*$/, '').split('\n');
  const start = lines.findIndex(l => l === `${parent}:`);
  if (start < 0) return `${lines.join('\n')}\n${parent}:\n  ${key}: ${value}\n`.replace(/^\n/, '');
  let i = start + 1;
  for (; i < lines.length && /^\s/.test(lines[i]); i++) {
    if (new RegExp(`^\\s+${key}:`).test(lines[i])) { lines[i] = lines[i].replace(/:.*$/, `: ${value}`); return `${lines.join('\n')}\n`; }
  }
  lines.splice(start + 1, 0, `  ${key}: ${value}`);
  return `${lines.join('\n')}\n`;
}

/** profile.yaml: the id of the profile in use, null when none */
export function currentProfile(profileYaml: string | null): string | null {
  const v = topScalar(profileYaml, 'current');
  return v && v !== 'null' && v !== '~' ? v : null;
}

/** The controller socket of the running core among /tmp names (the newest pid wins; the helper is not it) */
export function pickSocket(names: string[]): string | null {
  const cores = names.filter(n => /^mihomo-party-\d+-\d+\.sock$/.test(n))
    .sort((a, b) => Number(/-(\d+)\.sock$/.exec(b)![1]) - Number(/-(\d+)\.sock$/.exec(a)![1]));
  return cores[0] ?? null;
}

/** Windows named pipes Clash Party opens for its core: MihomoParty\mihomo-admin-<user>-<pid> when it runs as
 *  administrator, MihomoParty\mihomo-user-<user>-<pid> otherwise (both measured on My Windows; first seen on Clash Party
 *  1.9.1); this user's, newest pid first. The service / helper pipes are not it */
export function pickPipe(names: string[], user: string): string | null {
  const re = /^MihomoParty[\\/]mihomo-(?:admin|user)-(.+)-(\d+)$/i;
  const mine = names.map(n => re.exec(n)).filter((m): m is RegExpExecArray => !!m && m[1].toLowerCase() === user.toLowerCase())
    .sort((a, b) => Number(b[2]) - Number(a[2]));
  return mine[0]?.[0] ?? null;
}
