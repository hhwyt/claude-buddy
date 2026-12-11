#!/usr/bin/env node
// Source scan (V-01, V-02). Exit 1 on any hit.
//  - ui/**/*.{ts,css,html}: no hard-coded colors (#hex, rgb(), hsl()) outside ui/tokens.css; no gradients anywhere
//  - user-facing strings in ui/** and electron/**: no banned words (傻瓜, 搭子)
//  - the green of the old status colors never comes back (V-01: 白天全橙，不用绿)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const hits = [];
const walk = (dir, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!['node_modules', 'build', 'assets'].includes(e.name)) walk(p, out); }
    else out.push(p);
  }
  return out;
};
const rel = p => path.relative(root, p).split(path.sep).join('/');
const scan = (files, re, why) => {
  for (const f of files) {
    const lines = fs.readFileSync(f, 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (/lint-scan:\s*allow/.test(line)) return;
      if (re.test(line)) hits.push(`${rel(f)}:${i + 1}  ${why}: ${line.trim().slice(0, 120)}`);
    });
  }
};

const ui = walk(path.join(root, 'ui')).filter(f => /\.(ts|css|html)$/.test(f));
scan(ui.filter(f => rel(f) !== 'ui/tokens.css'), /#[0-9a-fA-F]{3,8}\b(?![\w-])|\b(rgba?|hsla?)\(/, 'hard-coded color (use tokens.css)');
scan(ui, /gradient\(/i, 'gradient');
scan(ui.filter(f => rel(f) === 'ui/tokens.css'), /#(0e9f4d|4a7c59|33d17a|28c840|00a240)\b/i, 'green status color (V-01)');
scan([...walk(path.join(root, 'ui')), ...walk(path.join(root, 'electron'))].filter(f => /\.(ts|html)$/.test(f)), /傻瓜|搭子/, 'banned word');

if (hits.length) { console.error(hits.join('\n')); console.error(`\n${hits.length} lint hit(s)`); process.exit(1); }
console.log('lint-scan: clean');
