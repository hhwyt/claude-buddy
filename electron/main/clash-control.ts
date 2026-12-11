// The running core's REST API over its controller socket / pipe: read and switch the Claude group (F-01), read the
// mode, hot-reload the config (F-02: never restart Clash Party for a rule change).
import { GROUP, PROXY_NAME } from '../core/clash';

export type SocketCall = (socketPath: string, method: string, path: string, body?: unknown, timeoutMs?: number) => Promise<{ status: number; text: string }>;

export function createClashControl(controller: () => string | null, call: SocketCall, sleep: (ms: number) => Promise<void> = ms => new Promise(r => setTimeout(r, ms))) {
  const request = async (method: string, path: string, body?: unknown) => {
    const socket = controller();
    if (!socket) return null;
    const r = await call(socket, method, path, body);
    return r.status ? r : null;
  };
  const parse = (text: string) => { try { return JSON.parse(text) as Record<string, unknown>; } catch { return null; } };
  return {
    async group(): Promise<{ now: string | null; members: string[] } | null> {
      const r = await request('GET', `/proxies/${encodeURIComponent(GROUP)}`);
      const g = r && r.status === 200 ? parse(r.text) : null;
      if (!g) return null;
      return { now: typeof g.now === 'string' ? g.now : null, members: Array.isArray(g.all) ? g.all.map(String) : [] };
    },
    async selectLocked(): Promise<boolean> {
      const r = await request('PUT', `/proxies/${encodeURIComponent(GROUP)}`, { name: PROXY_NAME });
      return !!r && r.status === 204;
    },
    async mode(): Promise<string | null> {
      const r = await request('GET', '/configs');
      const c = r && r.status === 200 ? parse(r.text) : null;
      return typeof c?.mode === 'string' ? c.mode.toLowerCase() : null;
    },
    /** Reloads the config file and waits for the core to answer again (the socket may change on reload) */
    async reload(configPath: string): Promise<boolean> {
      const r = await request('PUT', '/configs?force=true', { path: configPath });
      if (!r || (r.status !== 204 && r.status !== 200)) return false;
      for (let i = 0; i < 20; i++) {
        if (await request('GET', '/version')) return true;
        await sleep(500);
      }
      return false;
    },
    async alive(): Promise<boolean> { return !!(await request('GET', '/version')); },
  };
}

export type ClashControl = ReturnType<typeof createClashControl>;
