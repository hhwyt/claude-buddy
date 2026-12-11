// L2: HTTP through Clash's port (a fake CONNECT proxy), the STUN client, the controller calls, the runner, storage.
import * as dgram from 'node:dgram';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { aesCipher, loadDataKey } from '../../electron/main/cipher';
import { createClashControl } from '../../electron/main/clash-control';
import { httpGet, socketRequest } from '../../electron/main/http';
import { bindingRequest, mappedAddress, stunAddresses } from '../../electron/main/stun';
import { createStore, emptyGuard } from '../../electron/main/store';
import { nodeFs } from '../../electron/platform/node-fs';
import { runCommand, spawnDetached } from '../../electron/platform/run';
import { installSkill, parseEndpoints, platformFor } from '../../electron/main/runtime';
import { startWorld } from '../fakes/world.mjs';

const closers: (() => Promise<unknown> | void)[] = [];
afterEach(async () => { for (const c of closers.splice(0)) await c(); });

async function origin(handler: http.RequestListener) {
  const s = http.createServer(handler);
  await new Promise<void>(r => s.listen(0, '127.0.0.1', () => r()));
  closers.push(() => new Promise(r => { s.closeAllConnections(); s.close(r); }));
  return (s.address() as net.AddressInfo).port;
}
/** A minimal CONNECT proxy, like Clash's mixed port */
async function connectProxy(seen: string[]) {
  const socks = new Set<net.Socket>();
  const s = net.createServer(client => {
    socks.add(client);
    client.once('data', head => {
      const m = /^CONNECT ([^:]+):(\d+)/.exec(head.toString());
      if (!m) { client.end('HTTP/1.1 400 Bad\r\n\r\n'); return; }
      seen.push(`${m[1]}:${m[2]}`);
      if (m[1] === 'refuse.example') { client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); return; }
      const up = net.connect(Number(m[2]), '127.0.0.1', () => { client.write('HTTP/1.1 200 Connection established\r\n\r\n'); up.pipe(client); client.pipe(up); });
      up.on('error', () => client.destroy());
    });
  });
  await new Promise<void>(r => s.listen(0, '127.0.0.1', () => r()));
  closers.push(() => new Promise(r => { for (const c of socks) c.destroy(); s.close(r); }));
  return (s.address() as net.AddressInfo).port;
}

describe('http', () => {
  it('G-02 a GET through Clash\'s port goes through an HTTP CONNECT tunnel', async () => {
    const port = await origin((req, res) => { res.writeHead(200, { 'x-a': ['1', '2'] }); res.end(`ip=1.2.3.4 ${req.method}`); });
    const seen: string[] = [];
    const proxy = await connectProxy(seen);
    const a = await httpGet(`http://127.0.0.1:${port}/cdn-cgi/trace`, { proxyPort: proxy });
    expect(a).toMatchObject({ ok: true, status: 200, text: 'ip=1.2.3.4 GET', headers: { 'x-a': '1, 2' } });
    expect(seen).toEqual([`127.0.0.1:${port}`]);
    expect((await httpGet('http://refuse.example/', { proxyPort: proxy })).ok).toBe(false);
    const post = await httpGet(`http://127.0.0.1:${port}/`, { method: 'POST', body: '{"a":1}' });
    expect(post.text).toBe('ip=1.2.3.4 POST');
  });

  it('G-03 no answer is a plain failure, never an exception', async () => {
    expect((await httpGet('not a url')).ok).toBe(false);
    expect((await httpGet('http://127.0.0.1:1/', { timeoutMs: 500 })).ok).toBe(false);
    expect((await httpGet('http://127.0.0.1:9/', { proxyPort: 1, timeoutMs: 500 })).ok).toBe(false);
    const slow = await origin(() => { /* never answers */ });
    expect((await httpGet(`http://127.0.0.1:${slow}/`, { timeoutMs: 200 })).ok).toBe(false);
    const held = new Set<net.Socket>();
    const hang = net.createServer(c => { held.add(c); });
    await new Promise<void>(r => hang.listen(0, '127.0.0.1', () => r()));
    closers.push(() => new Promise(r => { for (const c of held) c.destroy(); hang.close(r); }));
    expect((await httpGet('https://x.example/', { proxyPort: (hang.address() as net.AddressInfo).port, timeoutMs: 200 })).ok).toBe(false);
    expect(await socketRequest('/nonexistent/socket', 'GET', '/version')).toEqual({ status: 0, text: '' });
  });
});

describe('clash controller', () => {
  it('F-01 reads and switches the Claude group, reads the mode, reloads and waits for the core', async () => {
    const world = await startWorld();
    closers.push(() => world.close());
    const c = createClashControl(() => world.socketPath, socketRequest, async () => undefined);
    expect(await c.group()).toEqual({ now: 'Claude-住宅', members: ['Claude-住宅', 'REJECT'] });
    world.state.group.now = 'REJECT';
    expect(await c.selectLocked()).toBe(true);
    expect(world.state.group.now).toBe('Claude-住宅');
    expect(await c.mode()).toBe('rule');
    expect(await c.alive()).toBe(true);
    expect(await c.reload('/nope.yaml')).toBe(true);
    world.state.hasGroup = false;
    expect(await c.group()).toBeNull();
    const none = createClashControl(() => null, socketRequest);
    expect([await none.group(), await none.selectLocked(), await none.mode(), await none.reload('x'), await none.alive()]).toEqual([null, false, null, false, false]);
    world.state.down = true;
    const deadCore = createClashControl(() => world.socketPath, async () => ({ status: 200, text: 'not json' }), async () => undefined);
    expect(await deadCore.group()).toBeNull();
    expect(await deadCore.mode()).toBeNull();
    const neverBack = createClashControl(() => 'x', async (_s, m) => (m === 'PUT' ? { status: 204, text: '' } : { status: 0, text: '' }), async () => undefined);
    expect(await neverBack.reload('x')).toBe(false);
  });
});

describe('stun', () => {
  it('T-02 WebRTC test: the address a STUN server reports', async () => {
    const id = Buffer.alloc(12, 7);
    expect(bindingRequest(id).readUInt16BE(0)).toBe(1);
    const reply = (type: number, ip: number[]) => {
      const b = Buffer.alloc(32);
      b.writeUInt16BE(0x0101, 0); b.writeUInt16BE(12, 2); b.writeUInt32BE(0x2112a442, 4); id.copy(b, 8);
      b.writeUInt16BE(type, 20); b.writeUInt16BE(8, 22); b[25] = 1;
      const x = type === 0x20 ? ip.map((v, i) => v ^ [0x21, 0x12, 0xa4, 0x42][i]) : ip;
      x.forEach((v, i) => { b[28 + i] = v; });
      return b;
    };
    expect(mappedAddress(reply(0x20, [198, 51, 100, 17]), id)).toBe('198.51.100.17');
    expect(mappedAddress(reply(0x01, [1, 2, 3, 4]), id)).toBe('1.2.3.4');
    expect(mappedAddress(Buffer.alloc(4), id)).toBeNull();
    expect(mappedAddress(reply(0x20, [1, 1, 1, 1]), Buffer.alloc(12))).toBeNull();
    const server = dgram.createSocket('udp4');
    server.on('message', (m, rinfo) => {
      const tid = m.subarray(8, 20);
      const b = Buffer.alloc(32);
      b.writeUInt16BE(0x0101, 0); b.writeUInt16BE(12, 2); b.writeUInt32BE(0x2112a442, 4); tid.copy(b, 8);
      b.writeUInt16BE(0x20, 20); b.writeUInt16BE(8, 22); b[25] = 1; [5, 6, 7, 8].forEach((v, i) => { b[28 + i] = v ^ [0x21, 0x12, 0xa4, 0x42][i]; });
      server.send(b, rinfo.port, rinfo.address);
    });
    await new Promise<void>(r => server.bind(0, '127.0.0.1', () => r()));
    closers.push(() => { server.close(); });
    expect(await stunAddresses([['127.0.0.1', server.address().port]], 1000)).toEqual(['5.6.7.8']);
    expect(await stunAddresses([['127.0.0.1', 9]], 200)).toBeNull();
  });
});

describe('storage', () => {
  it('Z-01 secrets are sealed with AES-256-GCM; the key file is made once', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-store-'));
    closers.push(() => fs.rmSync(dir, { recursive: true, force: true }));
    const key = loadDataKey(nodeFs, path.join(dir, 'k.bin'));
    expect(loadDataKey(nodeFs, path.join(dir, 'k.bin'))).toEqual(key);
    expect(() => aesCipher(new Uint8Array(3))).toThrow();
    const store = createStore(nodeFs, dir, aesCipher(key));
    const sealed = store.seal('pw');
    expect(sealed).not.toContain('pw');
    expect(store.open(sealed)).toBe('pw');
    expect(store.open('garbage')).toBeNull();
    expect(store.open(null)).toBeNull();
    expect(store.load().tzGate).toBe(true);
    fs.writeFileSync(path.join(dir, 'state.json'), '{bad');
    expect(store.load().tzGate).toBe(true);
    fs.writeFileSync(path.join(dir, 'kills.json'), '{"not":"a list"}');
    expect(store.kills()).toEqual([]);
    expect(store.guard()).toEqual(emptyGuard());
    expect(nodeFs.readText(path.join(dir, 'none'))).toBeNull();
    expect(nodeFs.readBytes(path.join(dir, 'none'))).toBeNull();
    expect(nodeFs.readLink(path.join(dir, 'none'))).toBeNull();
    expect(nodeFs.list(path.join(dir, 'none'))).toEqual([]);
  });

  it('S-04 the skill is written to ~/.claudebuddy/skill and replaced on every start', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-skill-'));
    closers.push(() => fs.rmSync(dir, { recursive: true, force: true }));
    const target = path.join(dir, 'skill');
    fs.mkdirSync(target);
    fs.writeFileSync(path.join(target, 'old.md'), 'old');
    installSkill(path.join(__dirname, '..', '..', 'resources'), target);
    expect(fs.existsSync(path.join(target, 'old.md'))).toBe(false);
    expect(fs.readFileSync(path.join(target, 'SKILL.md'), 'utf8')).toContain('name: claudebuddy');
    installSkill(path.join(dir, 'none'), target);
    expect(fs.existsSync(path.join(target, 'SKILL.md'))).toBe(true);
  });
});

describe('runtime', () => {
  it('Z-02 test addresses only when given; the real ones go through Clash', () => {
    expect(parseEndpoints(undefined).viaProxy).toBe(true);
    expect(parseEndpoints('{bad').trace).toBe('https://claude.ai/cdn-cgi/trace');
    expect(parseEndpoints('{"trace":"http://127.0.0.1:1/trace"}')).toMatchObject({ trace: 'http://127.0.0.1:1/trace', viaProxy: false });
    const host = { exe: 'x', appPath: null, distDir: 'd', resourcesDir: 'r', notify: () => undefined, openUrl: async () => undefined, langs: () => ({ browser: [], system: '' }) };
    expect(platformFor({ ...host, env: {} }).os).toBe(process.platform === 'win32' ? 'win' : 'mac');
    expect(platformFor({ ...host, env: { CLAUDEBUDDY_SANDBOX: os.tmpdir() } }).home).toBe(path.join(os.tmpdir(), 'home'));
  });

  it('L-02 the runner passes arguments without a shell and stdin when given', async () => {
    const node = process.execPath;
    const r = await runCommand(node, ['-e', 'process.stdin.on("data", d => process.stdout.write(String(d).toUpperCase()))'], { input: 'a b; rm -rf' });
    expect(r).toMatchObject({ code: 0, stdout: 'A B; RM -RF' });
    expect((await runCommand('/definitely/not/here', [])).code).toBe(127);
    expect((await runCommand(node, ['-e', 'process.exit(3)'])).code).toBe(3);
    expect((await runCommand(node, ['-e', 'setTimeout(()=>{},5000)'], { timeoutMs: 100 })).code).not.toBe(0);
  });

  it('L-06 a detached program keeps its output in the log and gives its pid; one that cannot start gives null', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-detach-'));
    const log = path.join(dir, 'trace.log');
    const pid = await spawnDetached(process.execPath, ['-e', 'console.log("ip=1.2.3.4"); console.error("curl: (7) x")'], log);
    expect(pid).toBeGreaterThan(0);
    for (let i = 0; i < 100 && !(fs.existsSync(log) && fs.readFileSync(log, 'utf8').includes('curl: (7)')); i++) await new Promise(res => setTimeout(res, 50));
    expect(fs.readFileSync(log, 'utf8')).toContain('ip=1.2.3.4');
    expect(await spawnDetached('/definitely/not/here', [], log)).toBeNull();
    expect(await spawnDetached(process.execPath, [], path.join(dir, 'no', 'such', 'dir', 'log'))).toBeNull();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
