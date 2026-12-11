// The locked IP and where it comes from (L-04): a HumansLive order (API token, member account or guest order) or the
// user's own fixed IP typed in a local prompt (host:port:用户名:密码). Pure parsing; the requests are made by
// main/humanslive.ts. Ported from claude-no-ban-made-easy/skill/residential-ip.
import type { ProxyLine } from './types';

export const SITE = 'https://humanslive.ai';
export const SHOP = 'https://shop.humanslive.ai';

/** Order facts from the shop; the proxy is null once the IP has expired */
export interface OrderInfo {
  proxy: ProxyLine | null;
  /** yyyy-mm-dd */
  expiresOn: string | null;
  status: 'active' | 'expiring' | 'expired' | null;
  autoRenew: boolean | null;
  balance: number | null;
  renewPrice: number | null;
  orderUrl: string | null;
  renewUrl: string | null;
}

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
export const isIpv4 = (s: string): boolean => IPV4.test(s.trim());

const HOSTNAME = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

/** The user's own fixed IP: host:port:user:pass (host an IPv4 address or a gateway name), optionally prefixed
 *  socks5:// or http:// (default socks5) */
export function parseOwnProxy(input: string): ProxyLine | null {
  let text = input.trim();
  let protocol: ProxyLine['protocol'] = 'socks5';
  const scheme = /^(socks5|http):\/\//i.exec(text);
  if (scheme) { protocol = scheme[1].toLowerCase() as ProxyLine['protocol']; text = text.slice(scheme[0].length); }
  const parts = text.split(':');
  if (parts.length < 4) return null;
  const [server, portText, username] = parts;
  const password = parts.slice(3).join(':');
  const port = Number(portText);
  if (!(isIpv4(server) || HOSTNAME.test(server)) || !Number.isInteger(port) || port < 1 || port > 65535 || !username || !password) return null;
  return { server, port, protocol, username, password };
}

/** Proxy-Seller writes dd.mm.yyyy; kept as yyyy-mm-dd */
export function parseExpiry(text: string | null | undefined): string | null {
  const m = /(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(text ?? '');
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
}

/** One IP block of the delivery text (发货内容), preferring the IP already in use */
export function parseDelivery(text: string, preferredIp: string | null = null): { proxy: ProxyLine; expiresOn: string | null } | null {
  const blocks = text.split(/【IP \d+】/).filter(b => b.includes('IP：'));
  const parsed = blocks.map(block => {
    const get = (label: string) => (new RegExp(`${label}：\\s*(\\S+)`).exec(block) ?? [])[1] ?? null;
    return {
      proxy: { server: get('IP') ?? '', port: Number(get('SOCKS5 端口')), protocol: 'socks5' as const, username: get('用户名') ?? '', password: get('密码') ?? '' },
      expiresOn: parseExpiry(get('到期')),
    };
  }).filter(p => isIpv4(p.proxy.server) && p.proxy.port > 0 && p.proxy.username && p.proxy.password);
  return parsed.find(p => p.proxy.server === preferredIp) ?? parsed[0] ?? null;
}

/** The 「API 地址」 and 「API 令牌」 lines of a delivery text, if it has them */
export function apiAccessIn(text: string): { orderNo: string; token: string } | null {
  const orderNo = (/API 地址：\s*\S*\/api\/ip\/(\S+)/.exec(text) ?? [])[1];
  const token = (/API 令牌：\s*(\S+)/.exec(text) ?? [])[1];
  return orderNo && token ? { orderNo: decodeURIComponent(orderNo), token } : null;
}

interface ApiProxy { ip?: string; portSocks?: number; portHttp?: number; login?: string; password?: string; expiresAt?: string }
interface ApiAnswer {
  status?: string; expiresAt?: string; autoRenew?: boolean; balance?: number; renewPrice?: number;
  orderUrl?: string; renewUrl?: string; proxies?: ApiProxy[];
}

/** humanslive.ai/api/ip/<order> answer → OrderInfo */
export function parseApiAnswer(data: ApiAnswer, preferredIp: string | null = null): OrderInfo {
  const proxies = (data.proxies ?? []).filter(p => p.ip && p.portSocks && p.login && p.password);
  const chosen = proxies.find(p => p.ip === preferredIp) ?? proxies[0];
  const expiresAt = chosen?.expiresAt ?? data.expiresAt;
  const status = data.status === 'active' || data.status === 'expiring' || data.status === 'expired' ? data.status : null;
  return {
    proxy: chosen ? { server: chosen.ip!, port: chosen.portSocks!, protocol: 'socks5', username: chosen.login!, password: chosen.password! } : null,
    expiresOn: expiresAt ? expiresAt.slice(0, 10) : null,
    status,
    autoRenew: typeof data.autoRenew === 'boolean' ? data.autoRenew : null,
    balance: typeof data.balance === 'number' ? data.balance : null,
    renewPrice: typeof data.renewPrice === 'number' ? data.renewPrice : null,
    orderUrl: data.orderUrl ?? null,
    renewUrl: data.renewUrl ?? null,
  };
}

/** Every string inside a JSON value (the shop's order detail hides the delivery text somewhere inside) */
export function allStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach(v => allStrings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach(v => allStrings(v, out));
  return out;
}

/** Guest orders authenticate with base64url("email\npassword") */
export function guestAuthorization(email: string, password: string): string {
  return `Guest ${Buffer.from(`${email.trim().toLowerCase()}\n${password.trim()}`, 'utf8').toString('base64url')}`;
}

/** Whole days until the end of expiresOn (local time); null when unknown */
export function daysLeft(expiresOn: string | null, now: number): number | null {
  if (!expiresOn) return null;
  const end = new Date(`${expiresOn}T23:59:59`).getTime();
  return Number.isNaN(end) ? null : Math.floor((end - now) / 86_400_000);
}

/** User-facing sentence for an IP API error code */
export function apiErrorText(status: number, code: string | null): string {
  const messages: Record<string, string> = {
    unauthorized: 'API 令牌不对。核对发货内容里「API 令牌」那一行。',
    not_found: '没查到这个订单的 IP。订单号用「API 地址」末尾那一段（形如 DJ…-01）。',
    guest_order: '游客订单没有钱包，不能自动续费。',
    too_many_requests: '查询太频繁，一分钟后再试。',
  };
  return (code && messages[code]) || `HumansLive 暂时出错（${status}），稍后再试。`;
}
