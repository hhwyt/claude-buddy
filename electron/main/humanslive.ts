// HumansLive orders (L-04): the IP API for orders with an API token, the shop API for older member and guest orders.
// Secrets travel only in headers and request bodies, never in a URL or a log line.
import { allStrings, apiAccessIn, apiErrorText, guestAuthorization, parseApiAnswer, parseDelivery, type OrderInfo } from '../core/residential';
import type { HttpAnswer, GetOptions } from './http';

export type Http = (url: string, opts?: GetOptions) => Promise<HttpAnswer>;
export interface OrderLogin { mode: 'token' | 'account' | 'guest'; orderNo: string; email: string | null; secret: string }

export class OrderError extends Error {}

const json = (a: HttpAnswer): Record<string, unknown> | null => { try { return JSON.parse(a.text); } catch { return null; } };

export function createHumansLive(http: Http, urls: { ipApi: string; shopApi: string }) {
  async function viaToken(orderNo: string, token: string, preferredIp: string | null): Promise<OrderInfo> {
    const a = await http(`${urls.ipApi}/${encodeURIComponent(orderNo)}`, { headers: { authorization: `Bearer ${token}` }, timeoutMs: 20_000 });
    if (!a.status) throw new OrderError('连不上 HumansLive，检查网络后再试。');
    const body = json(a);
    if (!a.ok || !body) throw new OrderError(apiErrorText(a.status, typeof body?.error === 'string' ? body.error : null));
    return parseApiAnswer(body, preferredIp);
  }

  /** Member and guest orders: the delivery text inside the order detail; a text with an API token moves to the token */
  async function viaShop(login: OrderLogin, preferredIp: string | null): Promise<{ info: OrderInfo; upgrade: { orderNo: string; token: string } | null }> {
    let authorization: string;
    let orderPath: string;
    if (login.mode === 'guest') {
      authorization = guestAuthorization(login.email ?? '', login.secret);
      orderPath = `/guest/orders/${encodeURIComponent(login.orderNo)}`;
    } else {
      const a = await http(`${urls.shopApi}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: login.email, password: login.secret }), timeoutMs: 20_000 });
      const r = json(a) as { status_code?: number; msg?: string; data?: { token?: string; requires_totp?: boolean } } | null;
      if (!a.status) throw new OrderError('连不上 HumansLive 商城，检查网络后再试。');
      if (!r || r.status_code !== 0) throw new OrderError(`商城登录失败：${r?.msg ?? a.status}。核对账号邮箱和登录密码。`);
      if (r.data?.requires_totp) throw new OrderError('这个账号开了两步验证，命令行登不了。用发货内容里的「API 令牌」绑定。');
      authorization = `Bearer ${r.data?.token}`;
      orderPath = `/orders/${encodeURIComponent(login.orderNo)}`;
    }
    const detail = await http(`${urls.shopApi}${orderPath}`, { headers: { authorization }, timeoutMs: 20_000 });
    const d = json(detail) as { status_code?: number; msg?: string; data?: unknown } | null;
    if (!d || d.status_code !== 0) throw new OrderError(`商城没查到这个订单：${d?.msg ?? detail.status}。核对订单号、邮箱和密码。`);
    let text = allStrings(d.data).find(s => s.includes('用户名：') && s.includes('密码：'));
    if (!text) {
      const download = await http(`${urls.shopApi}${orderPath}/fulfillment/download`, { headers: { authorization }, timeoutMs: 20_000 });
      if (download.text.includes('用户名：')) text = download.text;
    }
    if (!text) throw new OrderError('订单还没有发货内容（可能刚付款，还在发货中），过几分钟再试。');
    const upgrade = apiAccessIn(text);
    const parsed = parseDelivery(text, preferredIp);
    if (!parsed) throw new OrderError('发货内容里没找到 IP、端口、用户名、密码，请到社群咨询。');
    return {
      info: { proxy: parsed.proxy, expiresOn: parsed.expiresOn, status: null, autoRenew: null, balance: null, renewPrice: null, orderUrl: null, renewUrl: null },
      upgrade,
    };
  }

  return {
    /** The order now; login may come back changed to the token the delivery text carries */
    async fetch(login: OrderLogin, preferredIp: string | null): Promise<{ info: OrderInfo; login: OrderLogin }> {
      if (login.mode === 'token') return { info: await viaToken(login.orderNo, login.secret, preferredIp), login };
      const r = await viaShop(login, preferredIp);
      if (!r.upgrade) return { info: r.info, login };
      const next: OrderLogin = { mode: 'token', orderNo: r.upgrade.orderNo, email: login.email, secret: r.upgrade.token };
      return { info: await viaToken(next.orderNo, next.secret, preferredIp), login: next };
    },
  };
}
