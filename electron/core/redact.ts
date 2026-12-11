// Secret redaction (H-01, L-02, Z-01). Everything that could carry a password, token or subscription link passes
// through hide() before it reaches a log line, the page, the CLI output or a copied report.

const PATTERNS: [RegExp, string][] = [
  // Authorization headers and bearer tokens
  [/(Bearer\s+|Guest\s+)[A-Za-z0-9._~+/=-]{6,}/g, '$1****'],
  // password: "…" / "password":"…" / password=… (YAML, JSON, query strings)
  [/((?:password|passwd|token|secret|api[_-]?key|login)["']?\s*[:=]\s*["']?)[^\s"',&}]{2,}/gi, '$1****'],
  // 「API 令牌：…」「密码：…」 lines of a delivery text
  [/((?:API 令牌|令牌|密码)[：:]\s*)\S+/g, '$1****'],
  // host:port:user:pass (the own-IP form, L-04)
  [/\b((?:\d{1,3}\.){3}\d{1,3}:\d{2,5}:[^:\s]+:)\S+/g, '$1****'],
  // https links with a query (subscription links carry their secret there)
  [/(https:\/\/[^\s?#"']+)\?[^\s"']+/g, '$1?****'],
];

export function hide(text: string): string {
  let out = text;
  for (const [re, to] of PATTERNS) out = out.replace(re, to);
  return out;
}

/** 「ab***」: the only form a password ever takes on screen */
export const maskSecret = (secret: string | null | undefined): string => (secret ? `${secret.slice(0, 2)}***` : '');
