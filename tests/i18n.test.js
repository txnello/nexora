// Translations: EN and IT tables have the same keys, every text used by the code is in the table, no UI text is hardcoded in the HTML.
// (Port of the two translation checks of Run-Tests.ps1; the XAML scan becomes a scan of the renderer HTML / templates.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const it = JSON.parse(fs.readFileSync(path.join(root, 'renderer/locales/it.json'), 'utf8'));
const en = JSON.parse(fs.readFileSync(path.join(root, 'renderer/locales/en.json'), 'utf8'));

function walk(dir, ext, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'assets' && e.name !== 'locales') walk(p, ext, out); } else if (ext.some((x) => p.endsWith(x))) out.push(p);
  }
  return out;
}

test('EN and IT tables have exactly the same keys, and no Italian text is empty', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(it).sort());
  for (const [k, v] of Object.entries(it)) assert.ok(typeof v === 'string' && v.trim() !== '', 'empty translation: ' + k);
  for (const [k, v] of Object.entries(en)) assert.equal(v, k, 'the English text is the key');
});

test('placeholders are the same in both languages', () => {
  for (const [k, v] of Object.entries(it)) {
    const a = [...k.matchAll(/\{(\d+)\}/g)].map((m) => m[1]).sort().join(',');
    const b = [...v.matchAll(/\{(\d+)\}/g)].map((m) => m[1]).sort().join(',');
    assert.equal(b, a, `placeholders differ: ${k}`);
  }
});

test("every t('...') text used in the renderer code has an Italian translation", () => {
  const miss = [];
  for (const f of walk(path.join(root, 'renderer'), ['.js', '.html'])) {
    const x = fs.readFileSync(f, 'utf8');
    for (const m of x.matchAll(/(?<![\w.$])t\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g)) {
      const k = (m[1] ?? m[2]).replace(/\\(['"\\])/g, '$1').replace(/\\n/g, '\n');
      if (!(k in it)) miss.push(`${path.basename(f)}: ${k}`);
    }
  }
  assert.deepEqual(miss, [], 'missing: ' + miss.join(' | '));
});

test('no visible text is hardcoded in index.html (everything goes through data-i18n / t())', () => {
  const file = path.join(root, 'renderer/index.html');
  if (!fs.existsSync(file)) return;
  const html = fs.readFileSync(file, 'utf8').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<svg[\s\S]*?<\/svg>/gi, '').replace(/<title>NEXORA<\/title>/, ''); // the brand name is not translated
  const bad = [];
  for (const m of html.matchAll(/>([^<>]+)</g)) { const v = m[1].trim(); if (/[A-Za-z]{2,}/.test(v)) bad.push(v); }
  for (const m of html.matchAll(/\b(?:title|placeholder|aria-label|alt)="([^"]*)"/g)) { if (/[A-Za-z]{2,}/.test(m[1])) bad.push(m[0]); }
  assert.deepEqual(bad, [], 'hardcoded text: ' + bad.join(' | '));
});
