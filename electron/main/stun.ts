// WebRTC leak test (T-02): what a public STUN server sees when this computer sends it UDP, as a browser's WebRTC
// would. If that address is the real (direct) exit, a web page can learn the real IP around the proxy.
import * as dgram from 'node:dgram';
import { randomBytes } from 'node:crypto';

export const STUN_SERVERS: [string, number][] = [['stun.l.google.com', 19302], ['stun.cloudflare.com', 3478]];
const MAGIC = 0x2112a442;

/** RFC 5389 binding request */
export function bindingRequest(id: Buffer): Buffer {
  const b = Buffer.alloc(20);
  b.writeUInt16BE(0x0001, 0);
  b.writeUInt16BE(0, 2);
  b.writeUInt32BE(MAGIC, 4);
  id.copy(b, 8);
  return b;
}

/** The IPv4 address in a binding response (XOR-MAPPED-ADDRESS, else MAPPED-ADDRESS); null when there is none */
export function mappedAddress(msg: Buffer, id: Buffer): string | null {
  if (msg.length < 20 || msg.readUInt16BE(0) !== 0x0101 || !msg.subarray(8, 20).equals(id)) return null;
  let off = 20;
  let plain: string | null = null;
  while (off + 4 <= msg.length) {
    const type = msg.readUInt16BE(off), len = msg.readUInt16BE(off + 2);
    const v = msg.subarray(off + 4, off + 4 + len);
    if (v.length >= 8 && v[1] === 0x01) {
      if (type === 0x0020) return [0, 1, 2, 3].map(i => v[4 + i] ^ ((MAGIC >>> (24 - 8 * i)) & 0xff)).join('.');
      if (type === 0x0001) plain = [...v.subarray(4, 8)].join('.');
    }
    off += 4 + len + ((4 - (len % 4)) % 4);
  }
  return plain;
}

/** Public addresses STUN servers report; null when none answered */
export async function stunAddresses(servers = STUN_SERVERS, timeoutMs = 3000): Promise<string[] | null> {
  const results = await Promise.all(servers.map(([host, port]) => new Promise<string | null>(resolve => {
    const sock = dgram.createSocket('udp4');
    const id = randomBytes(12);
    const done = (v: string | null) => { clearTimeout(timer); try { sock.close(); } catch { /* closed */ } resolve(v); };
    const timer = setTimeout(() => done(null), timeoutMs);
    sock.on('error', () => done(null));
    sock.on('message', m => { const a = mappedAddress(m, id); if (a) done(a); });
    sock.send(bindingRequest(id), port, host, e => { if (e) done(null); });
  })));
  const found = [...new Set(results.filter((x): x is string => !!x))];
  return found.length ? found : null;
}
