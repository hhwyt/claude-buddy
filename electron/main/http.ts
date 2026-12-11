// Plain HTTP(S) GET, either direct or through Clash's mixed port (an HTTP CONNECT tunnel), with the time it took.
// Node only (no Electron), so the App, the background guard and the CLI share it. Never throws: an answer that did not
// come is { ok: false }.
import * as http from 'node:http';
import * as https from 'node:https';
import * as net from 'node:net';
import * as tls from 'node:tls';

export interface HttpAnswer { ok: boolean; status: number; text: string; ms: number; headers: Record<string, string> }
export interface GetOptions {
  /** Clash's mixed port: tunnel through it */
  proxyPort?: number;
  timeoutMs?: number;
  headers?: Record<string, string>;
  method?: 'GET' | 'PUT' | 'POST';
  body?: string;
}

const FAILED = (ms: number): HttpAnswer => ({ ok: false, status: 0, text: '', ms, headers: {} });
const MAX_BODY = 2 * 1024 * 1024;

/** A TLS socket to host:443 through an HTTP CONNECT proxy on 127.0.0.1:port */
function tunnel(port: number, host: string, targetPort: number, timeoutMs: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const sock = net.connect(port, '127.0.0.1');
    const timer = setTimeout(() => { sock.destroy(); reject(new Error('timeout')); }, timeoutMs);
    sock.once('error', e => { clearTimeout(timer); reject(e); });
    sock.once('connect', () => sock.write(`CONNECT ${host}:${targetPort} HTTP/1.1\r\nHost: ${host}:${targetPort}\r\n\r\n`));
    let head = '';
    const onData = (chunk: Buffer) => {
      head += chunk.toString('latin1');
      const end = head.indexOf('\r\n\r\n');
      if (end < 0) return;
      sock.off('data', onData);
      clearTimeout(timer);
      if (!/^HTTP\/1\.[01] 200/.test(head)) { sock.destroy(); reject(new Error(head.split('\r\n')[0])); return; }
      resolve(sock);
    };
    sock.on('data', onData);
  });
}

export async function httpGet(url: string, opts: GetOptions = {}): Promise<HttpAnswer> {
  const started = Date.now();
  const timeoutMs = opts.timeoutMs ?? 10_000;
  let u: URL;
  try { u = new URL(url); } catch { return FAILED(0); }
  const secure = u.protocol === 'https:';
  const port = Number(u.port) || (secure ? 443 : 80);
  try {
    let socket: net.Socket | undefined;
    if (opts.proxyPort) {
      const raw = await tunnel(opts.proxyPort, u.hostname, port, timeoutMs);
      socket = secure ? tls.connect({ socket: raw, servername: u.hostname }) : raw;
    }
    return await new Promise<HttpAnswer>(resolve => {
      const lib = secure ? https : http;
      const req = lib.request({
        host: u.hostname, port, path: `${u.pathname}${u.search}`, method: opts.method ?? 'GET',
        headers: { 'user-agent': 'ClaudeBuddy', ...(opts.headers ?? {}), ...(opts.body ? { 'content-length': Buffer.byteLength(opts.body) } : {}) },
        ...(socket ? { createConnection: () => socket! } : {}),
        agent: socket ? false : undefined,
        timeout: timeoutMs,
      }, res => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (c: Buffer) => { size += c.length; if (size <= MAX_BODY) chunks.push(c); });
        res.on('end', () => {
          const status = res.statusCode ?? 0;
          const headers = Object.fromEntries(Object.entries(res.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : String(v ?? '')]));
          resolve({ ok: status >= 200 && status < 300, status, text: Buffer.concat(chunks).toString('utf8'), ms: Date.now() - started, headers });
        });
        res.on('error', () => resolve(FAILED(Date.now() - started)));
      });
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.on('error', () => resolve(FAILED(Date.now() - started)));
      if (opts.body) req.write(opts.body);
      req.end();
    });
  } catch {
    return FAILED(Date.now() - started);
  }
}

/** A request to a local controller over a unix socket (Mac) or a named pipe (Windows) */
export function socketRequest(socketPath: string, method: string, path: string, body?: unknown, timeoutMs = 5000): Promise<{ status: number; text: string }> {
  return new Promise(resolve => {
    const data = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request({
      socketPath, path, method, timeout: timeoutMs,
      headers: data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {},
    }, res => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', () => resolve({ status: 0, text: '' }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', () => resolve({ status: 0, text: '' }));
    if (data) req.write(data);
    req.end();
  });
}
