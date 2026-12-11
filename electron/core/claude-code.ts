// Claude Code reads ~/.claude/settings.json: its env.HTTPS_PROXY / HTTP_PROXY send the CLI through Clash's port, the
// only way out the firewall rules leave it (X-01). Merged: every other field the user has is kept.

export const proxyUrl = (port: number) => `http://127.0.0.1:${port}`;

const parse = (text: string | null): Record<string, unknown> | null => {
  if (!text || !text.trim()) return {};
  try { const o = JSON.parse(text); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch { return null; }
};

/** settings.json with the two proxy variables set; null when the file is not a JSON object (left alone) */
export function withProxy(text: string | null, port: number): string | null {
  const o = parse(text);
  if (!o) return null;
  const env = o.env && typeof o.env === 'object' && !Array.isArray(o.env) ? { ...(o.env as Record<string, unknown>) } : {};
  env.HTTPS_PROXY = proxyUrl(port);
  env.HTTP_PROXY = proxyUrl(port);
  return `${JSON.stringify({ ...o, env }, null, 2)}\n`;
}

/** Whether both variables point at this port */
export function hasProxy(text: string | null, port: number): boolean {
  const env = (parse(text)?.env ?? {}) as Record<string, unknown>;
  return env.HTTPS_PROXY === proxyUrl(port) && env.HTTP_PROXY === proxyUrl(port);
}

/** settings.json without the variables ClaudeBuddy wrote (only when they still are ours); null = nothing to change */
export function withoutProxy(text: string | null, port: number): string | null {
  const o = parse(text);
  if (!o || !o.env || typeof o.env !== 'object') return null;
  const env = { ...(o.env as Record<string, unknown>) };
  let changed = false;
  for (const k of ['HTTPS_PROXY', 'HTTP_PROXY']) if (env[k] === proxyUrl(port)) { delete env[k]; changed = true; }
  if (!changed) return null;
  const next: Record<string, unknown> = { ...o, env };
  if (!Object.keys(env).length) delete next.env;
  return `${JSON.stringify(next, null, 2)}\n`;
}
