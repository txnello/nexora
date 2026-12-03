// check-imports.mjs - verifies that every named import of the renderer modules exists in the imported module (a typo would
// otherwise only show up when the page is loaded). Usage: node tools/check-imports.mjs
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'renderer');
const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== 'locales' && e.name !== 'assets') walk(p); } else if (p.endsWith('.js')) files.push(p);
  }
}(root));

let bad = 0;
const exportsCache = new Map();
async function exportsOf(file) {
  if (!exportsCache.has(file)) {
    const src = fs.readFileSync(file, 'utf8');
    const names = new Set();
    for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z0-9_$]+)/g)) names.add(m[1]);
    for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) for (const part of m[1].split(',')) { const n = part.trim().split(/\s+as\s+/).pop(); if (n) names.add(n); }
    exportsCache.set(file, names);
  }
  return exportsCache.get(file);
}
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*'(\.[^']+)'/g)) {
    const target = path.resolve(path.dirname(f), m[2]);
    if (!fs.existsSync(target)) { console.log(`${path.relative(root, f)}: missing module ${m[2]}`); bad++; continue; }
    const have = await exportsOf(target);
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/)[0];
      if (name && !have.has(name)) { console.log(`${path.relative(root, f)}: '${name}' is not exported by ${m[2]}`); bad++; }
    }
  }
}
console.log(bad === 0 ? 'imports OK (' + files.length + ' files)' : bad + ' bad import(s)');
process.exit(bad === 0 ? 0 : 1);
void pathToFileURL;
