// Helper used during the port. The Italian table comes from Strings.ps1 (dumped by tools/dump-strings.ps1 into
// renderer/locales/it.raw.json when you re-run the dump); the strings that only exist in the Electron UI live in
// tools/ui-extra-strings.json. This script merges both into renderer/locales/{en,it}.json (idempotent: without it.raw.json
// it starts from the current it.json). en.json maps every key (the English text) to itself, so both languages have the same keys.
import fs from 'node:fs';
const url = (u) => new URL(u, import.meta.url);
const read = (u) => JSON.parse(fs.readFileSync(url(u), 'utf8').replace(/^﻿/, ''));
const baseFile = fs.existsSync(url('../renderer/locales/it.raw.json')) ? '../renderer/locales/it.raw.json' : '../renderer/locales/it.json';
const all = { ...read(baseFile), ...read('./ui-extra-strings.json') };
const keys = Object.keys(all).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
const it = {}, en = {};
for (const k of keys) { it[k] = all[k]; en[k] = k; }
fs.writeFileSync(url('../renderer/locales/it.json'), JSON.stringify(it, null, 2) + '\n');
fs.writeFileSync(url('../renderer/locales/en.json'), JSON.stringify(en, null, 2) + '\n');
console.log('keys', keys.length);
