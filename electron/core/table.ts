// The CLI's output (L-01): one table for an AI to read, the conclusion on the last line.

/** Two-column table in plain text, columns padded by display width (CJK counts double) */
/** Columns a string takes in a terminal (CJK counts double) */
export const displayWidth = (s: string): number => [...s].reduce((n, ch) => n + (/[\u1100-\uffff]/.test(ch) ? 2 : 1), 0);

export function table(rows: [string, string][], conclusion: string): string {
  const width = displayWidth;
  const w = Math.max(4, ...rows.map(r => width(r[0])));
  const lines = rows.map(([k, v]) => `${k}${' '.repeat(w - width(k))}  ${v}`);
  return [...lines, '', `结论：${conclusion}`].join('\n');
}

export const STATUS_MARK: Record<string, string> = { ok: '✓', risk: '!', bad: '✕', info: '·', wait: '…' };
