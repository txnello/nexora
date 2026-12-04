// Project folders: names and rules (core), the disk operations (lib) and the behaviour of the App (link, retention, deletion, copy on data folder change).
// Every test uses a throw-away folder inside the OS temp directory.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeApp, makeClock, tempDir, cleanupTemp, newIn } from './helpers.js';
import {
  isValidFolderName, sanitizeFolderName, buildFolderName, repairFolderField, repairRetentionDays, parseRetentionInput, expiredFolderTasks,
  DEFAULT_RETENTION_DAYS, PROJECT_FOLDERS_DIR,
} from '../renderer/core/folders.js';
import { repairSettings, getDefaultSettings } from '../renderer/core/config.js';
import { repairTasks } from '../renderer/core/tasks.js';
import { FileStore } from '../lib/storage.js';
import { App } from '../renderer/core/app.js';

after(() => cleanupTemp());
const DAY = 86400000;

// ------------------------------------------------------------------ core: names

test('folder names: only a single, safe path segment is valid', () => {
  for (const ok of ['DEV-1001 - Report', 'a', 'Résumé 2026', 'x'.repeat(100)]) assert.equal(isValidFolderName(ok), true, ok);
  for (const bad of ['', '.', '..', 'a/b', 'a\\b', 'C:x', 'a:b', 'a*b', 'a?b', 'a"b', 'a<b', 'a|b', 'a.', 'a ', ' a', 'CON', 'nul.txt', 'COM1', 'x'.repeat(101), 'a\u0000b', '../x', null, undefined, 5, {}]) {
    assert.equal(isValidFolderName(bad), false, JSON.stringify(bad));
  }
});

test('folder names: sanitizing and the suggested name', () => {
  assert.equal(sanitizeFolderName('a/b\\c:d*e?'), 'a b c d e');
  assert.equal(sanitizeFolderName('  many   spaces  '), 'many spaces');
  assert.equal(sanitizeFolderName('trailing dots...'), 'trailing dots');
  assert.equal(sanitizeFolderName('CON'), '_CON');
  assert.equal(buildFolderName('DEV-1001', 'Prepare the report'), 'DEV-1001 - Prepare the report');
  assert.equal(buildFolderName('DEV-1', 'a/b'), 'DEV-1 - a b');
  assert.ok(isValidFolderName(buildFolderName('DEV-1', 'x'.repeat(500))));
  assert.ok(isValidFolderName(buildFolderName('', '')));
  assert.equal(repairFolderField('ok name'), 'ok name');
  assert.equal(repairFolderField('../evil'), '');
  assert.equal(repairFolderField(42), '');
});

// ------------------------------------------------------------------ core: retention setting and rule

test('retention: default 30 days, whole numbers >= 1, null = no limit, anything else = default', () => {
  assert.equal(getDefaultSettings().projectFolderRetentionDays, DEFAULT_RETENTION_DAYS);
  assert.equal(DEFAULT_RETENTION_DAYS, 30);
  assert.equal(repairSettings({}).projectFolderRetentionDays, 30);
  assert.equal(repairSettings(null).projectFolderRetentionDays, 30);
  assert.equal(repairSettings({ projectFolderRetentionDays: 1 }).projectFolderRetentionDays, 1);
  assert.equal(repairSettings({ projectFolderRetentionDays: 999999 }).projectFolderRetentionDays, 999999);
  assert.equal(repairSettings({ projectFolderRetentionDays: null }).projectFolderRetentionDays, null);
  for (const bad of [0, -3, 1.5, 'x', '7', 1000000, NaN, true]) assert.equal(repairSettings({ projectFolderRetentionDays: bad }).projectFolderRetentionDays, 30, String(bad));
  assert.equal(repairRetentionDays(undefined, false), 30);
});

test('retention: the numeric field accepts whole numbers 1..999999 only', () => {
  assert.equal(parseRetentionInput('30'), 30);
  assert.equal(parseRetentionInput(' 7 '), 7);
  assert.equal(parseRetentionInput('999999'), 999999);
  for (const bad of ['', '0', '-1', '1.5', '1e3', 'abc', '1000000', '١٢']) assert.equal(parseRetentionInput(bad), null, bad);
});

test('retention: the countdown starts at completion, not at creation', () => {
  const now = new Date(2026, 5, 10, 12, 0, 0);
  const tasks = [
    { id: 'a', folder: 'A', completedAt: null },                                   // open for six months: never expires
    { id: 'b', folder: 'B', completedAt: new Date(now.getTime() - 4 * DAY).toISOString() },
    { id: 'c', folder: 'C', completedAt: new Date(now.getTime() - 2 * DAY).toISOString() },
    { id: 'd', folder: '', completedAt: new Date(now.getTime() - 40 * DAY).toISOString() }, // no folder: nothing to delete
  ];
  assert.deepEqual(expiredFolderTasks(tasks, 3, now).map((x) => x.id), ['b']);
  assert.deepEqual(expiredFolderTasks(tasks, 1, now).map((x) => x.id), ['b', 'c']);
  assert.deepEqual(expiredFolderTasks(tasks, null, now), []);
  assert.deepEqual(expiredFolderTasks(tasks, 30, now), []);
});

test('tasks: the folder field is repaired (valid name or empty) and old files without it load', () => {
  const s = repairSettings({});
  const list = repairTasks([{ id: 'x1', code: 'T-1', title: 'a', folder: 'Good name' }, { id: 'x2', code: 'T-2', title: 'b', folder: '../bad' }, { id: 'x3', code: 'T-3', title: 'c' }], s, new Date());
  assert.deepEqual(list.map((x) => x.folder), ['Good name', '', '']);
});

// ------------------------------------------------------------------ lib: on disk

test('disk: create gives unique names, list shows only real folders, remove deletes the content', async () => {
  const { store, dir } = await makeApp();
  const a = await store.folderCreate('Project A');
  const b = await store.folderCreate('Project A');
  assert.equal(a, 'Project A');
  assert.equal(b, 'Project A (2)');
  fs.writeFileSync(path.join(dir, PROJECT_FOLDERS_DIR, a, 'file.txt'), 'x');
  fs.writeFileSync(path.join(dir, PROJECT_FOLDERS_DIR, 'stray-file.txt'), 'x'); // a file is not a project folder
  assert.deepEqual((await store.folderList()).sort(), ['Project A', 'Project A (2)']);
  assert.equal(await store.folderRemove(a), true);
  assert.equal(fs.existsSync(path.join(dir, PROJECT_FOLDERS_DIR, a)), false);
  assert.equal(await store.folderRemove(a), false); // already gone
});

test('disk: a bad name never reaches the file system', async () => {
  const { store, dir } = await makeApp();
  await store.folderCreate('keep me');
  for (const bad of ['..', '../keep me', 'a/b', 'C:\\Windows', '', 'x'.repeat(200)]) {
    await assert.rejects(() => store.folderCreate(bad), /Invalid folder name/, bad);
    await assert.rejects(() => store.folderRemove(bad), /Invalid folder name/, bad);
    assert.throws(() => store.folderPath(bad), /Invalid folder name/, bad);
  }
  assert.ok(fs.existsSync(path.join(dir, PROJECT_FOLDERS_DIR, 'keep me')));
});

test('disk: a link (junction / symlink) is not followed or deleted through', async () => {
  const { store, dir } = await makeApp();
  const outside = tempDir('nexora-outside-');
  fs.writeFileSync(path.join(outside, 'precious.txt'), 'x');
  fs.mkdirSync(path.join(dir, PROJECT_FOLDERS_DIR), { recursive: true });
  let linked = true;
  try { fs.symlinkSync(outside, path.join(dir, PROJECT_FOLDERS_DIR, 'link'), 'junction'); } catch { linked = false; }
  if (!linked) return; // the system does not allow links for this user: nothing to test
  assert.equal(store.folderPath('link'), null);
  assert.equal(await store.folderRemove('link'), false);
  assert.ok(fs.existsSync(path.join(outside, 'precious.txt')));
  assert.ok(!(await store.folderList()).includes('link'));
});

test('disk: list returns null (not []) when the data folder itself is missing', async () => {
  const { store, dir } = await makeApp();
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(await store.folderList(), null);
});

// ------------------------------------------------------------------ App

async function appWithTask(opts = {}) {
  const ctx = await makeApp(opts);
  const task = await ctx.app.addTask(newIn('DEV-1001', 'Prepare the report'));
  return { ...ctx, task };
}

test('app: a task has 0 or 1 folder; creating is optional; the name comes from code and title', async () => {
  const { app, store, dir, task } = await appWithTask();
  assert.equal(task.folder, '');
  await app.createProjectFolder(task.id);
  assert.equal(app.getTaskById(task.id).folder, 'DEV-1001 - Prepare the report');
  assert.ok(fs.existsSync(path.join(dir, PROJECT_FOLDERS_DIR, 'DEV-1001 - Prepare the report')));
  await assert.rejects(() => app.createProjectFolder(task.id), /already has a project folder/);
  assert.equal((await store.folderList()).length, 1);
  // saved in tasks.json, and read back
  const raw = JSON.parse(fs.readFileSync(path.join(dir, 'tasks.json'), 'utf8').replace(/^﻿/, ''));
  assert.equal(raw.tasks[0].folder, 'DEV-1001 - Prepare the report');
});

test('app: two tasks with the same title get two different folders (one task per folder)', async () => {
  const { app } = await makeApp();
  const a = await app.addTask(newIn('DEV-1', 'Same'));
  const b = await app.addTask(newIn('DEV-2', 'Same'));
  await app.createProjectFolder(a.id); await app.createProjectFolder(b.id);
  assert.notEqual(app.getTaskById(a.id).folder, app.getTaskById(b.id).folder);
});

test('app: no folder can be created for a completed task', async () => {
  const { app, task } = await appWithTask();
  await app.completeTask(task.id);
  await assert.rejects(() => app.createProjectFolder(task.id), /completed task/);
});

test('app: deleting the folder removes the link and the content; deleting twice is harmless', async () => {
  const { app, dir, task } = await appWithTask();
  await app.createProjectFolder(task.id);
  const name = app.getTaskById(task.id).folder;
  fs.writeFileSync(path.join(dir, PROJECT_FOLDERS_DIR, name, 'a.txt'), 'x');
  await app.deleteProjectFolder(task.id);
  assert.equal(app.getTaskById(task.id).folder, '');
  assert.equal(fs.existsSync(path.join(dir, PROJECT_FOLDERS_DIR, name)), false);
  await app.deleteProjectFolder(task.id); // no folder: nothing happens
  assert.ok(app.getTaskHistory(task.id).some((e) => /Project folder deleted/.test(e.text)));
});

test('app: a folder deleted outside NEXORA disappears from the task', async () => {
  const { app, dir, task } = await appWithTask();
  await app.createProjectFolder(task.id);
  fs.rmSync(path.join(dir, PROJECT_FOLDERS_DIR, app.getTaskById(task.id).folder), { recursive: true });
  assert.equal(await app.syncProjectFolders(), 1);
  assert.equal(app.getTaskById(task.id).folder, '');
  // and "open" on a vanished folder removes the link and says so
  await app.createProjectFolder(task.id);
  fs.rmSync(path.join(dir, PROJECT_FOLDERS_DIR, app.getTaskById(task.id).folder), { recursive: true });
  app.store.folderOpen = async () => { throw new Error('The folder does not exist any more'); };
  await assert.rejects(() => app.openProjectFolder(task.id), /no longer exists/);
  assert.equal(app.getTaskById(task.id).folder, '');
});

test('app: when the folder list cannot be read nothing is concluded (links are kept)', async () => {
  const { app, task } = await appWithTask();
  await app.createProjectFolder(task.id);
  app.store.folderList = async () => null;
  assert.equal(await app.syncProjectFolders(), 0);
  app.store.folderList = async () => { throw new Error('disk error'); };
  assert.equal(await app.syncProjectFolders(), 0);
  assert.ok(app.getTaskById(task.id).folder);
});

test('app: deleting a task (one or many) deletes its folder', async () => {
  const { app, dir } = await makeApp();
  const a = await app.addTask(newIn('DEV-1', 'One')); const b = await app.addTask(newIn('DEV-2', 'Two')); const c = await app.addTask(newIn('DEV-3', 'Three'));
  for (const x of [a, b, c]) await app.createProjectFolder(x.id);
  const names = [a, b, c].map((x) => app.getTaskById(x.id).folder);
  await app.removeTask(a.id);
  assert.equal(fs.existsSync(path.join(dir, PROJECT_FOLDERS_DIR, names[0])), false);
  await app.removeTasks([b.id, c.id]);
  for (const n of names) assert.equal(fs.existsSync(path.join(dir, PROJECT_FOLDERS_DIR, n)), false);
});

test('app: duplicating a task does not copy the folder link', async () => {
  const { app, task } = await appWithTask();
  await app.createProjectFolder(task.id);
  const copy = await app.copyTask(task.id);
  assert.equal(copy.folder, '');
  assert.ok(app.getTaskById(task.id).folder);
});

test('retention: the countdown starts when the task is completed (open 6 months, then done, then 3 days)', async () => {
  const clock = makeClock(new Date(2026, 0, 1, 9, 0, 0));
  const { app, dir, task } = await appWithTask({ clock });
  await app.setProjectFolderRetention(3);
  await app.createProjectFolder(task.id);
  const name = app.getTaskById(task.id).folder;
  const exists = () => fs.existsSync(path.join(dir, PROJECT_FOLDERS_DIR, name));

  clock.advance(180 * DAY);                       // six months of work: the folder stays
  assert.equal(await app.purgeExpiredProjectFolders(), 0); assert.ok(exists());

  await app.completeTask(task.id);                // Done: now the 3 days start
  clock.advance(2 * DAY + 23 * 3600000);          // 2 days 23 h later
  assert.equal(await app.purgeExpiredProjectFolders(), 0); assert.ok(exists());
  clock.advance(2 * 3600000);                     // just over 3 days
  assert.equal((await app.checkDayRollover()).folders, 1);
  assert.equal(exists(), false);
  assert.equal(app.getTaskById(task.id).folder, '');
  assert.ok(app.getTaskHistory(task.id).some((e) => /retention period/.test(e.text)));
});

test('retention: reopening a completed task cancels the countdown', async () => {
  const clock = makeClock(new Date(2026, 0, 1, 9, 0, 0));
  const { app, dir, task } = await appWithTask({ clock });
  await app.setProjectFolderRetention(3);
  await app.createProjectFolder(task.id);
  const name = app.getTaskById(task.id).folder;
  await app.completeTask(task.id);
  clock.advance(2 * DAY);
  await app.setTaskStatus(task.id, 'todo');       // reopened
  clock.advance(10 * DAY);
  assert.equal(await app.purgeExpiredProjectFolders(), 0);
  assert.ok(fs.existsSync(path.join(dir, PROJECT_FOLDERS_DIR, name)));
});

test('retention: no limit (null) keeps everything; setting it is validated and applied at once', async () => {
  const clock = makeClock(new Date(2026, 0, 1, 9, 0, 0));
  const { app, dir, task } = await appWithTask({ clock });
  await app.createProjectFolder(task.id);
  const name = app.getTaskById(task.id).folder;
  await app.completeTask(task.id);
  await app.setProjectFolderRetention(null);
  clock.advance(5000 * DAY);
  assert.equal(await app.purgeExpiredProjectFolders(), 0);
  assert.ok(fs.existsSync(path.join(dir, PROJECT_FOLDERS_DIR, name)));
  for (const bad of [0, -1, 1.5, '3', NaN, 1000000, undefined]) await assert.rejects(() => app.setProjectFolderRetention(bad), /whole number of days/, String(bad));
  await app.setProjectFolderRetention(5000);       // lowering the period applies immediately: 5000 days have passed
  assert.equal(app.getTaskById(task.id).folder, '');
  assert.equal(fs.existsSync(path.join(dir, PROJECT_FOLDERS_DIR, name)), false);
  // persisted
  const settings = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8').replace(/^﻿/, ''));
  assert.equal(settings.projectFolderRetentionDays, 5000);
});

test('retention: a folder that cannot be deleted keeps its link and is retried later', async () => {
  const clock = makeClock(new Date(2026, 0, 1, 9, 0, 0));
  const { app, task } = await appWithTask({ clock });
  await app.setProjectFolderRetention(1);
  await app.createProjectFolder(task.id);
  await app.completeTask(task.id);
  clock.advance(2 * DAY);
  const real = app.store.folderRemove;
  app.store.folderRemove = async () => { throw new Error('busy'); };
  assert.equal(await app.purgeExpiredProjectFolders(), 0);
  assert.ok(app.getTaskById(task.id).folder);
  app.store.folderRemove = real;
  assert.equal(await app.purgeExpiredProjectFolders(), 1);
});

// ------------------------------------------------------------------ data folder change

test('data folder change: Overwrite copies the folders with the data; the link keeps working', async () => {
  const { app, task, dir } = await appWithTask();
  await app.createProjectFolder(task.id);
  const name = app.getTaskById(task.id).folder;
  fs.writeFileSync(path.join(dir, PROJECT_FOLDERS_DIR, name, 'doc.txt'), 'hello');
  const target = tempDir('nexora-target-');
  await app.switchDataDirectory(target, 'Overwrite');
  assert.equal(fs.readFileSync(path.join(target, PROJECT_FOLDERS_DIR, name, 'doc.txt'), 'utf8'), 'hello');
  assert.equal(app.getTaskById(task.id).folder, name);
  assert.ok(fs.existsSync(path.join(dir, PROJECT_FOLDERS_DIR, name)), 'the original stays as a safety copy');
});

test('data folder change: Merge keeps one task per folder when both sides use the same folder name', async () => {
  const targetDir = tempDir('nexora-merge-target-');
  const t = await makeApp({ dir: targetDir });
  const tt = await t.app.addTask(newIn('DEV-1', 'Same title'));
  await t.app.createProjectFolder(tt.id);                       // target task: "DEV-1 - Same title"
  const s = await makeApp();
  const st = await s.app.addTask(newIn('DEV-1', 'Same title'));
  await s.app.createProjectFolder(st.id);                       // source task: same folder name
  const other = await s.app.addTask(newIn('DEV-9', 'Other'));
  await s.app.createProjectFolder(other.id);
  fs.writeFileSync(path.join(targetDir, PROJECT_FOLDERS_DIR, 'DEV-1 - Same title', 'mine.txt'), 'target');
  await s.app.switchDataDirectory(targetDir, 'Merge');
  const byFolder = new Map();
  for (const x of s.app.state.tasks) if (x.folder) byFolder.set(x.folder, (byFolder.get(x.folder) || 0) + 1);
  for (const [, n] of byFolder) assert.equal(n, 1, 'a folder is linked to exactly one task');
  assert.equal(fs.readFileSync(path.join(targetDir, PROJECT_FOLDERS_DIR, 'DEV-1 - Same title', 'mine.txt'), 'utf8'), 'target'); // not overwritten
  assert.ok(fs.existsSync(path.join(targetDir, PROJECT_FOLDERS_DIR, 'DEV-9 - Other')));
  assert.ok(s.app.state.tasks.find((x) => x.title === 'Other').folder);
});

// ------------------------------------------------------------------ a store without folders (browser preview)

test('a store without project folder support: nothing breaks, nothing is created', async () => {
  const dir = tempDir();
  const real = new FileStore(dir, { lock: false });
  const bare = { readJson: (n) => real.readJson(n), writeJson: (n, o) => real.writeJson(n, o), createSnapshot: (r) => real.createSnapshot(r), listSnapshots: () => real.listSnapshots(), deleteSnapshot: (p) => real.deleteSnapshot(p) };
  const app = new App(bare, { log: () => {} }); await app.init();
  const task = await app.addTask(newIn('DEV-1', 'x'));
  await assert.rejects(() => app.createProjectFolder(task.id), /desktop application/);
  assert.equal(await app.syncProjectFolders(), 0);
  assert.equal(await app.purgeExpiredProjectFolders(), 0);
  await app.removeTask(task.id);
});

// ------------------------------------------------------------------ a folder that cannot be deleted (Windows: open in Explorer, file in use, OneDrive)

import { ProjectFolders } from '../lib/projectFolders.js';
import { spawn } from 'node:child_process';
const eperm = () => Object.assign(new Error("EPERM: operation not permitted, rmdir 'x'"), { code: 'EPERM' });

test('busy folder: if files are still there the error says the folder is in use and nothing is lost', async () => {
  const dir = tempDir();
  const pf = new ProjectFolders(() => dir, { rm: async () => { throw eperm(); } });
  const name = pf.create('In use');
  fs.writeFileSync(path.join(dir, PROJECT_FOLDERS_DIR, name, 'open.docx'), 'x');
  await assert.rejects(() => pf.remove(name), (e) => e.code === 'folderBusy' && /in use/.test(e.message));
  assert.ok(fs.existsSync(path.join(dir, PROJECT_FOLDERS_DIR, name, 'open.docx')));
  // other errors are not disguised
  const pf2 = new ProjectFolders(() => dir, { rm: async () => { throw Object.assign(new Error('boom'), { code: 'EIO' }); } });
  await assert.rejects(() => pf2.remove(name), /boom/);
});

test('busy folder: the content is deleted first, and a folder that stays held but empty counts as deleted', async () => {
  const dir = tempDir();
  // the recursive delete of the folder always fails (as it does when a window holds it); files can be deleted one by one
  const pf = new ProjectFolders(() => dir, { rm: async (p) => { if (fs.statSync(p).isDirectory()) throw eperm(); fs.rmSync(p); } });
  const name = pf.create('Held by Explorer');
  fs.writeFileSync(path.join(dir, PROJECT_FOLDERS_DIR, name, 'a.txt'), 'x');
  assert.equal(await pf.remove(name), true);                 // content gone; the folder itself could be removed here
  assert.equal(fs.existsSync(path.join(dir, PROJECT_FOLDERS_DIR, name, 'a.txt')), false);
});

test('prune: only EMPTY folders that no task uses are removed', async () => {
  const dir = tempDir();
  const pf = new ProjectFolders(() => dir);
  const linked = pf.create('Linked and empty');
  const leftover = pf.create('Empty leftover');
  const full = pf.create('Unlinked with files');
  fs.writeFileSync(path.join(dir, PROJECT_FOLDERS_DIR, full, 'keep.txt'), 'x');
  assert.equal(await pf.pruneEmpty([linked]), 1);
  assert.equal(fs.existsSync(path.join(dir, PROJECT_FOLDERS_DIR, leftover)), false);
  assert.ok(fs.existsSync(path.join(dir, PROJECT_FOLDERS_DIR, linked)));
  assert.ok(fs.existsSync(path.join(dir, PROJECT_FOLDERS_DIR, full, 'keep.txt')));
});

// the real thing on Windows: a process whose working directory is the folder (like a file manager window showing it)
test('busy folder (Windows): a folder held by another process is emptied and then reported or finished, never half-deleted silently', { skip: process.platform !== 'win32' }, async () => {
  const dir = tempDir();
  const pf = new ProjectFolders(() => dir);
  const name = pf.create('Held by a process');
  const full = path.join(dir, PROJECT_FOLDERS_DIR, name);
  fs.writeFileSync(path.join(full, 'a.txt'), 'x');
  const child = spawn('powershell', ['-NoProfile', '-Command', 'Start-Sleep 20'], { cwd: full, stdio: 'ignore' });
  try {
    await new Promise((r) => setTimeout(r, 1500));
    const res = await pf.remove(name);                       // true: content deleted, the held empty folder is left over
    assert.equal(res, true);
    assert.equal(fs.existsSync(path.join(full, 'a.txt')), false, 'the file is gone');
  } finally { child.kill(); }
  await new Promise((r) => setTimeout(r, 800));
  await pf.pruneEmpty([]);                                    // once the process has gone the leftover is removed
  assert.equal(fs.existsSync(full), false);
});

test('app: deleting a busy folder keeps the link and shows a clear message; a later try works', async () => {
  const { app, task } = await appWithTask();
  await app.createProjectFolder(task.id);
  const real = app.store.folderRemove;
  app.store.folderRemove = async () => { throw Object.assign(new Error('x'), { code: 'folderBusy' }); };
  await assert.rejects(() => app.deleteProjectFolder(task.id), /in use\. Close the file manager window/);
  assert.ok(app.getTaskById(task.id).folder);
  app.store.folderRemove = real;
  await app.deleteProjectFolder(task.id);
  assert.equal(app.getTaskById(task.id).folder, '');
});
