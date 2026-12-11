// The 15 checks of the 工具 page (T-02, T-03) and the protect page's overall state (P-01, P-02, P-04). Pure: main
// gathers the facts (network, Clash, system), this file decides what they mean. The CLI's `claude-buddy check` prints the same
// rows (L-01).
import { GROUP, PROXY_NAME } from './clash';
import { sameZone, zoneName } from './geo';
import { ipCountStatus } from './ip-history';
import type { CheckRow, CheckStatus, FixKind } from './types';

/** Public resolvers in mainland China: a system DNS pointing at one leaks every lookup to a Chinese resolver */
export const CN_DNS = ['223.5.5.5', '223.6.6.6', '114.114.114.114', '114.114.115.115', '119.29.29.29', '182.254.116.116',
  '180.76.76.76', '1.2.4.8', '210.2.4.8', '117.50.10.10', '101.226.4.6', '218.30.118.6'];

export interface Facts {
  /** The IP Claude must use; null before setup */
  lockedIp: string | null;
  /** Time zone of the locked IP's location */
  lockedZone: string | null;
  direct: string | null;
  /** claude.ai/cdn-cgi/trace through Clash */
  cloudflare: string | null;
  /** api.ipify.org through Clash (our rules send it into the Claude group) */
  claude: string | null;
  clash: { installed: boolean; running: boolean; mode: string | null; tun: boolean; sysProxy: boolean };
  /** The Claude group on the running core; null when the core has none */
  group: { now: string | null; members: string[] } | null;
  systemZone: string;
  browserZone: string;
  ip30: number;
  /** Public IPs a STUN server saw over UDP (WebRTC); null when the test could not run */
  webrtc: string[] | null;
  systemDns: string[];
  dnsMode: string | null;
  clockSkew: number | null;
  browserLangs: string[];
  systemLang: string;
  claudeai: { ok: boolean; ms: number | null };
  tzGate: boolean;
  os: 'mac' | 'win';
}

const TIPS: Record<CheckRow['id'], string> = {
  direct: '不走代理时的真实 IP，只作对照',
  cloudflare: '网页看到的 IP，要和锁定 IP 一致',
  claude: 'Claude 看到的 IP，要和锁定 IP 一致',
  clash: '要在运行，规则模式',
  group: '只能选住宅节点或拒绝',
  tz: '要和 IP 所在地一致',
  browserTz: '网页里读到的时区，要和 IP 所在地一致',
  ip30: 'Claude 用过几个不同 IP：1 个通过，2–6 个有风险，7 个以上异常',
  webrtc: '网页能不能绕过代理拿到真实 IP',
  dns: '查域名时有没有用到中国的 DNS',
  dnsMode: 'fake-ip 时域名不会在本地解析',
  clock: '和标准时间差太多会被当成异常设备',
  browserLang: '浏览器语言里不能有中文',
  sysLang: '只作参考，不影响使用',
  claudeai: '用 Claude 的网络真的连一次',
};

const LABELS: Record<CheckRow['id'], string> = {
  direct: '直连出口', cloudflare: 'Cloudflare 出口', claude: 'Claude 出口', clash: 'Clash Party', group: 'Claude 代理组',
  tz: '时区', browserTz: '浏览器时区', ip30: '近 30 天 IP', webrtc: 'WebRTC', dns: 'DNS', dnsMode: 'DNS 模式', clock: '时钟',
  browserLang: '浏览器语言', sysLang: '系统语言', claudeai: 'claude.ai',
};

/** T-04: what the AI should aim for, generic (no address, path or name from this computer) */
function aiHints(os: 'mac' | 'win'): Record<CheckRow['id'], string> {
  const admin = os === 'mac' ? '要管理员密码，把命令给我，我自己运行' : '要管理员权限，把命令给我，我自己运行';
  return {
    direct: '只作对照，不用修',
    cloudflare: '期望：浏览器和 Claude 看到的出口都是锁定 IP（claude-buddy status 里能看到）；不一致说明分流规则被别的规则抢先了。运行 claude-buddy fix node，或 claude-buddy sync 重写 ClaudeBuddy 的规则',
    claude: '期望：Claude 代理组选的是住宅节点，出口是锁定 IP。运行 claude-buddy fix node',
    clash: '期望：Clash Party 在运行，规则模式，TUN 和系统代理都开着。没在运行就运行 claude-buddy fix clash；要退出或重启 Clash Party 时先问我',
    group: `期望：「${GROUP}」组里只有「${PROXY_NAME}」和 REJECT，选的是「${PROXY_NAME}」，住宅断了就拒绝、不降级。运行 claude-buddy fix node`,
    tz: `期望：系统时区和住宅 IP 所在地一致。运行 claude-buddy fix tz（${admin}）`,
    browserTz: '期望：浏览器时区和住宅 IP 所在地一致；改完系统时区后完全退出浏览器再打开',
    ip30: '期望：Claude 一直只用同一个固定 IP。线路本身会换 IP 的，换成固定的静态住宅 IP（由我自己决定，不要替我购买）',
    webrtc: os === 'mac'
      ? `期望：WebRTC 看不到真实 IP。常见原因是 IPv6 没进 Clash：关掉正在用的网络服务的 IPv6（networksetup -setv6off <服务名>，${admin}）`
      : `期望：WebRTC 看不到真实 IP。常见原因是 IPv6 没进 Clash：在网卡属性里关掉 IPv6（${admin}）`,
    dns: `期望：Claude 相关域名只用国外 DNS 解析，查不到任何中国 DNS。运行 claude-buddy fix dns（会关掉 Clash Party 的「自动设置系统 DNS」，要退出再打开 Clash Party，先问我）；系统 DNS 改成 8.8.8.8 和 1.1.1.1 ${admin}`,
    dnsMode: '期望：Clash 的 dns.enhanced-mode 是 fake-ip；nameserver 用境外 DoH，direct-nameserver 用国内 DoH（https://doh.pub/dns-query、https://dns.alidns.com/dns-query），否则国内直连的网站会解析超时',
    clock: os === 'mac' ? `期望：系统时间和网络时间偏差小于 2 秒（sudo sntp -sS time.apple.com，${admin}）` : `期望：系统时间和网络时间偏差小于 2 秒（w32tm /resync，${admin}）`,
    browserLang: '期望：浏览器语言里没有中文（在浏览器的语言设置里把英语放第一位、删掉中文，我自己改）',
    sysLang: '只作参考，不用修',
    claudeai: '期望：经本机代理能打开 https://claude.ai',
  };
}

const row = (id: CheckRow['id'], value: string, status: CheckStatus, fix: FixKind | undefined, hints: Record<CheckRow['id'], string>): CheckRow =>
  ({ id, label: LABELS[id], value, status, tip: TIPS[id], ...(fix ? { fix } : {}), ...(status === 'bad' || status === 'risk' ? { aiHint: hints[id] } : {}) });

const hasZh = (langs: string[]) => langs.some(l => /^zh\b/i.test(l));

export function evaluate(f: Facts, now: number): CheckRow[] {
  const hints = aiHints(f.os);
  const off = !f.clash.running;
  const exitRow = (id: 'cloudflare' | 'claude', ip: string | null): CheckRow => {
    if (off) return row(id, '查不到', 'bad', f.clash.installed ? 'clash' : undefined, hints);
    if (!ip) return row(id, '查不到', 'bad', 'node', hints);
    if (f.lockedIp && ip !== f.lockedIp) return row(id, `${ip}（应为 ${f.lockedIp}）`, 'bad', 'node', hints);
    return row(id, f.lockedIp ? `${ip} · 与锁定 IP 一致` : ip, f.lockedIp ? 'ok' : 'info', undefined, hints);
  };
  const zoneRow = (id: 'tz' | 'browserTz', zone: string): CheckRow => {
    if (!f.lockedZone) return row(id, zone, 'info', undefined, hints);
    if (sameZone(zone, f.lockedZone, now)) return row(id, zone, 'ok', undefined, hints);
    return row(id, zone, f.tzGate ? 'bad' : 'risk', 'tz', hints);
  };
  const clashValue = () => {
    if (!f.clash.installed) return row('clash', '没装', 'bad', undefined, hints);
    if (off) return row('clash', '未运行', 'bad', 'clash', hints);
    const mode = f.clash.mode === 'rule' ? '规则模式' : f.clash.mode === 'global' ? '全局模式' : f.clash.mode === 'direct' ? '直连模式' : '模式未知';
    const parts = [mode, ...(f.clash.tun ? ['TUN'] : []), ...(f.clash.sysProxy ? ['系统代理'] : [])].join(' · ');
    if (f.clash.mode !== 'rule') return row('clash', parts, 'bad', undefined, hints);
    return row('clash', parts, f.clash.tun || f.clash.sysProxy ? 'ok' : 'risk', undefined, hints);
  };
  const groupRow = (): CheckRow => {
    if (off) return row('group', '—', 'wait', undefined, hints);
    if (!f.group) return row('group', '没有 Claude 代理组', 'bad', 'node', hints);
    const extra = f.group.members.filter(m => m !== PROXY_NAME && m !== 'REJECT');
    if (extra.length) return row('group', `组里多了「${extra[0]}」`, 'bad', 'node', hints);
    if (f.group.now !== PROXY_NAME) return row('group', `被改成「${f.group.now ?? '—'}」`, 'bad', 'node', hints);
    return row('group', '已锁定住宅节点', 'ok', undefined, hints);
  };
  const leakDns = f.systemDns.find(d => CN_DNS.includes(d));
  const webrtcRow = (): CheckRow => {
    if (off) return row('webrtc', '—', 'wait', undefined, hints);
    if (!f.webrtc) return row('webrtc', '没测出来', 'info', undefined, hints);
    const leaked = f.webrtc.find(ip => ip === f.direct);
    return leaked ? row('webrtc', `泄露 · ${leaked}`, 'bad', undefined, hints) : row('webrtc', '未泄露', 'ok', undefined, hints);
  };
  const clockRow = (): CheckRow => {
    if (f.clockSkew === null) return row('clock', '—', 'wait', undefined, hints);
    const s = Math.abs(f.clockSkew);
    return row('clock', `偏差 ${s} 秒`, s < 2 ? 'ok' : s < 30 ? 'risk' : 'bad', undefined, hints);
  };
  return [
    row('direct', f.direct ?? '查不到', 'info', undefined, hints),
    exitRow('cloudflare', f.cloudflare),
    exitRow('claude', f.claude),
    clashValue(),
    groupRow(),
    zoneRow('tz', f.systemZone),
    zoneRow('browserTz', f.browserZone),
    row('ip30', `${f.ip30} 个`, ipCountStatus(f.ip30), undefined, hints),
    webrtcRow(),
    off ? row('dns', '—', 'wait', undefined, hints)
      : leakDns ? row('dns', `泄露 · ${leakDns}`, 'bad', 'dns', hints) : row('dns', '未泄露', 'ok', undefined, hints),
    off || !f.dnsMode ? row('dnsMode', '—', 'wait', undefined, hints)
      : row('dnsMode', f.dnsMode, f.dnsMode === 'fake-ip' ? 'ok' : 'risk', undefined, hints),
    clockRow(),
    row('browserLang', f.browserLangs.join(', ') || '—', hasZh(f.browserLangs) ? 'risk' : 'ok', undefined, hints),
    row('sysLang', /^zh/i.test(f.systemLang) ? '中文' : f.systemLang, 'info', undefined, hints),
    f.claudeai.ok ? row('claudeai', `可访问${f.claudeai.ms === null ? '' : ` · ${(f.claudeai.ms / 1000).toFixed(1)}s`}`, 'ok', undefined, hints)
      : row('claudeai', '无法访问', 'bad', off ? (f.clash.installed ? 'clash' : undefined) : 'node', hints),
  ];
}

// ---------- the protect page ----------

export type Overall = 'ok' | 'risk' | 'off';

export interface ProtectView {
  state: Overall;
  /** LOCKED / WARNING / BLOCKED (P-01) */
  word: 'LOCKED' | 'WARNING' | 'BLOCKED';
  /** 保护中 / 有风险 / 未保护 / 已拦截 (P-02) */
  title: string;
  /** One plain sentence, '' when everything is fine (P-02) */
  line: string;
  /** The one-click fix shown next to the sentence, null when there is none */
  fix: { kind: FixKind; label: string } | null;
  /** P-04 */
  rotating: boolean;
}

const FIX_LABEL: Record<FixKind, string> = { clash: '打开 Clash Party', node: '一键修复', dns: '一键修复', tz: '一键修复', netguard: '打开防直连' };

export function protectView(rows: CheckRow[], ctx: { netguard: boolean; daysLeft: number | null; ip30: number; tzGate: boolean; lockedZone: string | null }): ProtectView {
  const get = (id: CheckRow['id']) => rows.find(r => r.id === id)!;
  const clashOff = get('clash').status === 'bad';
  const drift = !clashOff && [get('cloudflare'), get('claude'), get('group')].some(r => r.status === 'bad');
  const tzBad = get('tz').status !== 'ok' && get('tz').status !== 'info';
  const tzBlock = tzBad && ctx.tzGate;
  const dnsLeak = get('dns').status === 'bad';
  const rotating = ctx.ip30 >= 2;
  const firstFix = (ids: CheckRow['id'][]) => {
    const r = ids.map(get).find(x => x.fix);
    return r?.fix ? { kind: r.fix, label: r.fix === 'tz' && ctx.lockedZone ? `改成${zoneName(ctx.lockedZone)}时区` : FIX_LABEL[r.fix] } : null;
  };
  if (clashOff) return { state: 'off', word: 'BLOCKED', title: '未保护', line: '代理断了，已暂停 Claude', fix: firstFix(['clash']), rotating };
  if (drift) return { state: 'off', word: 'BLOCKED', title: '已拦截', line: 'Claude 的 IP 变了，已暂停 Claude', fix: firstFix(['group', 'claude', 'cloudflare']), rotating };
  if (tzBlock) return { state: 'off', word: 'BLOCKED', title: '已拦截', line: '电脑看起来不在美国，已暂停 Claude', fix: firstFix(['tz']), rotating };
  const risk = (line: string, fix: ProtectView['fix']): ProtectView => ({ state: 'risk', word: 'WARNING', title: '有风险', line, fix, rotating });
  if (rotating) return risk(`30 天换了 ${ctx.ip30} 个 IP`, null);
  if (tzBad || dnsLeak) return risk('电脑看起来不在美国', firstFix(['tz', 'dns']));
  if (!ctx.netguard) return risk('代理断了会漏出真实 IP', { kind: 'netguard', label: FIX_LABEL.netguard });
  if (ctx.daysLeft !== null && ctx.daysLeft <= 3) return risk(ctx.daysLeft < 0 ? 'IP 已到期' : `IP ${ctx.daysLeft} 天后到期`, null);
  const other = rows.find(r => r.status === 'bad' || r.status === 'risk');
  if (other) return risk(`${other.label}有风险`, other.fix ? { kind: other.fix, label: FIX_LABEL[other.fix] } : null);
  return { state: 'ok', word: 'LOCKED', title: '保护中', line: '', fix: null, rotating };
}

/** 「N 项异常」 count on the 工具 page (bad only) */
export const badCount = (rows: CheckRow[]): number => rows.filter(r => r.status === 'bad').length;
