// Store + App smoke tests on throw-away temp folders (the real data folder and the registry pointer are never touched).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FileStore, makeTempDir, parseJsonText, acquireFolderLock } from '../lib/storage.js';
import { App } from '../renderer/core/app.js';
import { createZip, readZip } from '../renderer/core/zip.js';

const cleanups = [];
function tmp() { const d = makeTempDir(); cleanups.push(d); return d; }
test.after(() => { for (const d of cleanups) fs.rmSync(d, { recursive: true, force: true }); });

test('parseJsonText strips BOM and rejects empty / null', () => {
  assert.deepEqual(parseJsonText('﻿{"a":1}'), { a: 1 });
  assert.throws(() => parseJsonText('  '));
  assert.throws(() => parseJsonText('null'));
});

test('atomic write keeps a .bak of the previous file', async () => {
  const s = new FileStore(tmp(), { lock: false });
  await s.writeJson('tasks.json', { v: 1 });
  await s.writeJson('tasks.json', { v: 2 });
  assert.equal(JSON.parse(fs.readFileSync(path.join(s.dataPath, 'tasks.json'), 'utf8')).v, 2);
  assert.equal(JSON.parse(fs.readFileSync(path.join(s.dataPath, 'tasks.json.bak'), 'utf8')).v, 1);
  assert.equal(fs.existsSync(path.join(s.dataPath, 'tasks.json.tmp')), false);
  assert.throws(() => s.filePath('../evil.json'));
});

test('corrupt file: restored from .bak with a warning and the corrupt copy is kept', async () => {
  const s = new FileStore(tmp(), { lock: false });
  await s.writeJson('settings.json', { a: 1 });
  await s.writeJson('settings.json', { a: 2 });
  fs.writeFileSync(path.join(s.dataPath, 'settings.json'), '{broken');
  const r = await s.readJson('settings.json');
  assert.equal(r.source, 'backup');
  assert.equal(r.warning, 'restored');
  assert.equal(r.data.a, 1);
  assert.ok(fs.readdirSync(s.backupPath).some((f) => /^corrotto-\d{8}-\d{6}-settings\.json$/.test(f)));
  fs.writeFileSync(path.join(s.dataPath, 'settings.json.bak'), 'nope');
  const r2 = await s.readJson('settings.json');
  assert.equal(r2.warning, 'unusable');
});

test('zip round trip and snapshot listing / restore', async () => {
  const zip = await createZip([{ name: 'tasks.json', data: '{"x":"é"}' }]);
  const e = readZip(zip);
  assert.equal(e[0].name, 'tasks.json');
  assert.equal(new TextDecoder().decode(await e[0].read()), '{"x":"é"}');

  const s = new FileStore(tmp(), { lock: false });
  await s.writeJson('tasks.json', { v: 1 });
  const snap = await s.createSnapshot('manual');
  assert.match(path.basename(snap), /^snapshot-\d{8}-\d{6}-\d{3}-manual\.zip$/);
  await s.writeJson('tasks.json', { v: 2 });
  const list = await s.listSnapshots();
  assert.equal(list[0].reason, 'manual');
  await s.restoreArchive(snap);
  assert.equal((await s.readJson('tasks.json')).data.v, 1);
  assert.ok((await s.listSnapshots()).some((x) => x.reason === 'pre-import'));
  await assert.rejects(() => s.deleteSnapshot(path.join(s.dataPath, 'tasks.json')));
});

test('folder lock: second acquire fails while the first is held', () => {
  const d = tmp();
  const a = acquireFolderLock(d);
  assert.ok(a);
  // same process re-entry is allowed; a foreign live pid is not (simulate with parent pid)
  fs.writeFileSync(path.join(d, '.nexora.lock'), String(process.ppid));
  assert.equal(acquireFolderLock(d), null);
  fs.writeFileSync(path.join(d, '.nexora.lock'), '999999999');
  assert.ok(acquireFolderLock(d));
});

test('App.init on an empty folder creates the three files', async () => {
  const s = new FileStore(tmp(), { lock: false });
  const app = new App(s, { clock: () => new Date(2026, 5, 1, 10, 0, 0) });
  await app.init();
  for (const f of ['tasks.json', 'settings.json', 'history.json']) assert.ok(fs.existsSync(path.join(s.dataPath, f)), f);
  assert.equal(app.state.tasks.length, 0);
});
