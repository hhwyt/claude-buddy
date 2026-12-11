// The fake outside world for L2 and L4 tests: one HTTP server for every outside address ClaudeBuddy uses (Cloudflare
// trace, ipify, the direct echo, HumansLive's IP API, shop API and ip-check, the network check) and a fake Clash
// controller on a unix socket / named pipe. They share one state, so the exit the trace reports follows what the
// controller was told: the Claude group on Claude-住宅 with ClaudeBuddy's rules loaded → the residential IP; anything
// else → some other IP (drift); state.down → no answer at all.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

export const RESIDENTIAL = '203.0.113.10';
export const OTHER = '198.51.100.77';
export const DIRECT = '198.51.100.17';
export const TOKEN = 'tok_fake_0123456789';
export const ORDER = 'DJ0001-01';
/** The order's expiry date, 30 days from today so the protect page never turns into 「IP 已到期」 as the calendar moves on */
export const EXPIRES_ON = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

export function defaultState() {
  return {
    residentialIp: RESIDENTIAL, otherIp: OTHER, directIp: DIRECT,
    group: { now: 'Claude-住宅', all: ['Claude-住宅', 'REJECT'] }, hasGroup: true, rulesLoaded: true, mode: 'rule', down: false,
    /** IP API answer for the order */
    order: { status: 'active', autoRenew: false, balance: 12, renewPrice: 28, orderUrl: 'https://shop.humanslive.ai/orders/DJ0001', renewUrl: 'https://shop.humanslive.ai/me/wallet',
      proxies: [{ ip: RESIDENTIAL, portSocks: 50101, portHttp: 50100, login: 'hl_user', password: 'pw-secret-9', expiresAt: `${EXPIRES_ON}T00:00:00Z` }] },
    purity: { type: 'residential', score: 8, broadcast: false, flags: [], asn: { number: 2914, name: 'NTT-LTD-2914 - NTT America, Inc.' },
      locations: [{ source: 'DB-IP', country: 'US', region: 'California', city: 'Los Angeles' }] },
    networkOk: true,
    hits: [],
    reloads: 0,
  };
}

const traceIp = s => (s.down ? null : s.hasGroup && s.group.now === 'Claude-住宅' && s.rulesLoaded ? s.residentialIp : s.otherIp);

export async function startWorld(opts = {}) {
  const state = { ...defaultState(), ...(opts.state ?? {}) };
  const send = (res, status, body, type = 'application/json') => { res.writeHead(status, { 'content-type': type }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
  const readBody = req => new Promise(r => { let b = ''; req.on('data', c => { b += c; }); req.on('end', () => r(b)); });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    state.hits.push(`${req.method} ${url.pathname}`);
    if (url.pathname === '/network-check') return state.networkOk ? send(res, 200, 'online', 'text/plain') : send(res, 503, 'down', 'text/plain');
    if (url.pathname === '/trace') {
      const ip = traceIp(state);
      return ip ? send(res, 200, `fl=1\nh=claude.ai\nip=${ip}\nts=${(Date.now() / 1000).toFixed(3)}\nloc=US\n`, 'text/plain') : send(res, 502, '');
    }
    if (url.pathname === '/ipify') { const ip = traceIp(state); return ip ? send(res, 200, ip, 'text/plain') : send(res, 502, ''); }
    if (url.pathname === '/direct') return send(res, 200, state.directIp, 'text/plain');
    if (url.pathname === '/ip-check') return send(res, 200, { ip: url.searchParams.get('ip'), ...state.purity });
    if (url.pathname.startsWith('/api/ip/')) {
      if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(res, 401, { error: 'unauthorized' });
      if (decodeURIComponent(url.pathname.slice('/api/ip/'.length)) !== ORDER) return send(res, 404, { error: 'not_found' });
      return send(res, 200, state.order);
    }
    if (url.pathname === '/shop/auth/login') {
      const b = JSON.parse(await readBody(req) || '{}');
      return send(res, 200, b.password === 'account-pw' ? { status_code: 0, data: { token: 'sess' } } : { status_code: 1, msg: '密码错误' });
    }
    if (url.pathname.startsWith('/shop/orders/') || url.pathname.startsWith('/shop/guest/orders/')) {
      const ok = req.headers.authorization === 'Bearer sess' || /^Guest /.test(req.headers.authorization ?? '');
      if (!ok) return send(res, 200, { status_code: 1, msg: 'no' });
      const p = state.order.proxies[0];
      return send(res, 200, { status_code: 0, data: { fulfillment: { content: `【IP 1】\nIP：${p.ip}\nSOCKS5 端口：${p.portSocks}\n用户名：${p.login}\n密码：${p.password}\n到期：08.12.2026` } } });
    }
    send(res, 404, {});
  });

  // ---------- the Clash controller ----------
  const socketPath = process.platform === 'win32' ? `\\\\.\\pipe\\claudebuddy-test-${process.pid}-${Math.random().toString(36).slice(2)}`
    : path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cbsock-')), 'c.sock');
  const controller = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    state.hits.push(`clash ${req.method} ${url.pathname}`);
    if (state.down) { req.socket.destroy(); return; }
    if (url.pathname === '/version') return send(res, 200, { version: 'v1.19.15' });
    if (url.pathname === '/configs' && req.method === 'GET') return send(res, 200, { mode: state.mode });
    if (url.pathname === '/configs' && req.method === 'PUT') {
      const { path: file } = JSON.parse(await readBody(req) || '{}');
      const text = file && fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      state.reloads++;
      state.rulesLoaded = text.includes('Claude-住宅');
      state.hasGroup = state.rulesLoaded;
      if (state.rulesLoaded) state.group = { now: 'Claude-住宅', all: ['Claude-住宅', 'REJECT'] };
      res.writeHead(204); return res.end();
    }
    if (url.pathname === `/proxies/${encodeURIComponent('Claude')}` || url.pathname === '/proxies/Claude') {
      if (!state.hasGroup) return send(res, 404, { message: 'not found' });
      if (req.method === 'PUT') { state.group.now = JSON.parse(await readBody(req) || '{}').name; res.writeHead(204); return res.end(); }
      return send(res, 200, { name: 'Claude', type: 'Selector', now: state.group.now, all: state.group.all });
    }
    send(res, 404, {});
  });

  await new Promise(r => server.listen(0, '127.0.0.1', r));
  await new Promise(r => controller.listen(socketPath, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    state, socketPath, base,
    endpoints: { trace: `${base}/trace`, ipify: `${base}/ipify`, direct: `${base}/direct`, ipCheck: `${base}/ip-check`, ipApi: `${base}/api/ip`, shopApi: `${base}/shop` },
    networkCheck: `${base}/network-check`,
    close: () => new Promise(r => { server.closeAllConnections?.(); controller.closeAllConnections?.(); server.close(() => controller.close(() => r(undefined))); }),
  };
}
