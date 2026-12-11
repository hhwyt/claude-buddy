#!/usr/bin/env node
// Every acceptance id in design/approved-spec.md must have at least one test whose name starts with it.
// Ids: table rows that open with one, e.g. 「| P-01 | … |」. Test names: test('<ID> …') / it('<ID> …') in
// test/**/*.{test,spec}.{ts,mjs}. A test declared with .skip / .fixme / .todo does not count. Exit 1 and list what is
// missing. --report: print the table and always exit 0.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const specPath = process.env.SPEC_PATH ?? path.join(root, 'design', 'approved-spec.md');
if (!fs.existsSync(specPath)) { console.error(`${specPath} not found`); process.exit(1); }

/** Ids that open a table row: | P-01 | … */
export function idsFromTable(text) {
  const ids = new Set();
  for (const line of text.split('\n')) {
    const m = /^\|\s*([A-Z]-\d{2})\s*\|/.exec(line);
    if (m) ids.add(m[1]);
  }
  return ids;
}

const expected = idsFromTable(fs.readFileSync(specPath, 'utf8'));
const tested = new Set();
const walk = dir => {
  for (const e of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(test|spec)\.(ts|mjs)$/.test(e.name)) {
      const src = fs.readFileSync(p, 'utf8');
      for (const m of src.matchAll(/\b(?:test|it)((?:\.\w+)*)\(\s*['"`]([A-Z]-\d{2})\b/g)) {
        if (!/\.(skip|fixme|todo)\b/.test(m[1])) tested.add(m[2]);
      }
    }
  }
};
walk(path.join(root, 'test'));

const missing = [...expected].filter(id => !tested.has(id)).sort();
console.log(`spec ids: ${expected.size}  tested: ${expected.size - missing.length}  missing: ${missing.length}`);
if (missing.length) console.log(`missing: ${missing.join(' ')}`);
if (missing.length && !process.argv.includes('--report')) process.exit(1);
