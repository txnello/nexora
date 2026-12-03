// Port of Tests/Run-Tests.ps1, part 4 (lines 975-1300): version, data location and pointer, legacy migration, data folder switch / merge,
// branding, language, startup preferences, legacy settings, translations.
// The data-folder pointer uses a throw-away registry key (Windows) / a temp file (macOS, Linux): the real pointer is never read or written.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { makeApp, newIn, startOfToday, makeClock, tempDir, cleanupTemp } from './helpers.js';
import { FileStore, acquireFolderLock } from '../lib/storage.js';
import { DataPathPointer, resolveDataPath, defaultDataPath, importLegacyData } from '../lib/paths.js';
import { App } from '../renderer/core/app.js';
import { convertDefaultNames } from '../renderer/core/config.js';
import { getStatusScoreValue } from '../renderer/core/priority.js';
import { formatDueHint } from '../renderer/core/config.js';
import { setLanguage, t } from '../renderer/core/i18n.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const today = startOfToday();
const reject = (fn, msg) => assert.rejects(Promise.resolve().then(fn), undefined, msg);
const WIN = process.platform === 'win32';
const pointers = [];
function testPointer() {
  const p = new DataPathPointer({ registryKey: 'Software\\NexoraTest-' + crypto.randomBytes(16).toString('hex'), file: path.join(tempDir('nexora-ptr-'), 'ptr.json') });
  pointers.push(p);
  return p;
}
test.after(async () => { for (const p of pointers) await p.delete(); cleanupTemp(); });

test('Product: version is Major.Minor.Patch and package.json is the single source', () => {
  const v = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  assert.match(v, /^\d+\.\d+\.\d+$/, `version '${v}'`);
});

test('Product: personal data lives in the user profile folder, never next to the application', async () => {
  const profile = tempDir('nexora-profile-'); const appRoot = path.join(tempDir('nexora-app-'), 'no-portable-mode');
  const env = WIN ? { LOCALAPPDATA: profile } : { XDG_DATA_HOME: profile };
  const ptr = testPointer();
  const p = await resolveDataPath({ env, pointer: ptr, appRoot });
  assert.equal(p, defaultDataPath(env));
  if (WIN) assert.equal(p, path.join(profile, 'Nexora'));
  assert.ok(!p.toLowerCase().startsWith(appRoot.toLowerCase()), 'data path inside the app folder');
  const custom = path.join(tempDir('nexora-custom-'), 'cloud-data');
  await ptr.set(custom);
  assert.equal(await resolveDataPath({ env, pointer: ptr, appRoot }), custom, 'saved data path not used');
  assert.equal(await resolveDataPath({ env: { ...env, NEXORA_DATA: 'C:\\x\\override' }, pointer: ptr, appRoot }), 'C:\\x\\override');
});

test('Product: the chosen data folder is kept outside the data folders: nothing is written to the default folder and deleting it changes nothing', async () => {
  const profile = tempDir('nexora-profile-'); const appRoot = path.join(tempDir('nexora-app-'), 'no-portable-mode');
  const env = WIN ? { LOCALAPPDATA: profile } : { XDG_DATA_HOME: profile };
  const ptr = testPointer();
  const def = defaultDataPath(env);
  const custom = path.join(tempDir('nexora-custom-'), 'chosen-elsewhere');
  assert.equal(await resolveDataPath({ env, pointer: ptr, appRoot }), def, 'without a choice the default folder is expected');
  await ptr.set(custom);
  assert.equal(await ptr.get(), custom, 'choice not stored');
  assert.ok(!fs.existsSync(def), 'choosing a folder created or touched the default folder');
  fs.mkdirSync(def, { recursive: true }); fs.writeFileSync(path.join(def, 'tasks.json'), '{}');
  fs.rmSync(def, { recursive: true, force: true });
  assert.equal(await resolveDataPath({ env, pointer: ptr, appRoot }), custom, 'choice lost after deleting the default folder');
  assert.ok(!fs.existsSync(def), 'default folder recreated');
});

test('Product: a pointer file written by 1.0.5 or earlier is migrated to the registry and the old folder is no longer needed', { skip: !WIN && 'legacy pointer file exists on Windows only' }, async () => {
  const profile = tempDir('nexora-profile-'); const appRoot = path.join(tempDir('nexora-app-'), 'no-portable-mode');
  const env = { LOCALAPPDATA: profile };
  const ptr = testPointer();
  const def = path.join(profile, 'Nexora'); const custom = path.join(tempDir('nexora-custom-'), 'legacy-chosen');
  fs.mkdirSync(def, { recursive: true });
  fs.writeFileSync(path.join(def, 'data-path.txt'), '\uFEFF' + custom, 'utf8');
  assert.equal(await resolveDataPath({ env, pointer: ptr, appRoot }), custom, 'legacy pointer file not honoured');
  assert.equal(await ptr.get(), custom, 'legacy pointer not migrated to the registry');
  fs.writeFileSync(path.join(def, 'data-path.txt'), '\uFEFF' + path.join(os.tmpdir(), 'stale'), 'utf8');
  assert.equal(await resolveDataPath({ env, pointer: ptr, appRoot }), custom, 'stale legacy file overrode the registry');
  fs.rmSync(def, { recursive: true, force: true });
  assert.equal(await resolveDataPath({ env, pointer: ptr, appRoot }), custom, 'choice lost after deleting the old folder');
  assert.ok(!fs.existsSync(def), 'old folder recreated');
});

test('Product: a second instance does not open the same data folder (lock file) and a stale lock is taken over', () => {
  // The PowerShell test signals an activation event; Electron uses app.requestSingleInstanceLock() (see docs/DECISIONS.md) plus this data-folder lock.
  const d = tempDir('nexora-lock-');
  const first = acquireFolderLock(d);
  assert.ok(first, 'first instance could not lock the folder');
  fs.writeFileSync(path.join(d, '.nexora.lock'), String(process.ppid)); // a different, running process
  assert.equal(acquireFolderLock(d), null, 'second instance was allowed to use the folder');
  fs.writeFileSync(path.join(d, '.nexora.lock'), '2147483646'); // a process that does not exist
  const again = acquireFolderLock(d);
  assert.ok(again, 'stale lock not taken over');
  again.release();
  assert.ok(!fs.existsSync(path.join(d, '.nexora.lock')));
});

test('Product: legacy Data folder is COPIED to the new location (original untouched, nothing overwritten)', () => {
  const fakeRoot = tempDir('nexora-fakeapp-'); fs.mkdirSync(path.join(fakeRoot, 'Data'), { recursive: true });
  fs.writeFileSync(path.join(fakeRoot, 'Data', 'tasks.json'), '{"version":1,"tasks":[{"id":"z","code":"OLD-1","title":"legacy"}]}');
  fs.writeFileSync(path.join(fakeRoot, 'Data', 'settings.json'), '{"language":"it"}');
  const target = path.join(tempDir('nexora-new-'), 'newdata');
  assert.ok(importLegacyData(fakeRoot, target), 'not copied');
  assert.ok(fs.existsSync(path.join(target, 'tasks.json'))); assert.ok(fs.existsSync(path.join(fakeRoot, 'Data', 'tasks.json')), 'legacy original removed!');
  assert.equal(fs.readFileSync(path.join(target, 'tasks.json'), 'utf8'), fs.readFileSync(path.join(fakeRoot, 'Data', 'tasks.json'), 'utf8'));
  fs.writeFileSync(path.join(target, 'tasks.json'), 'USER CHANGES');
  assert.ok(!importLegacyData(fakeRoot, target), 'second run must not copy again');
  assert.equal(fs.readFileSync(path.join(target, 'tasks.json'), 'utf8').trim(), 'USER CHANGES');
});

test('Product: migrated legacy files load with the current code (compatibility with existing JSON)', async () => {
  const d = tempDir('nexora-compat-');
  fs.writeFileSync(path.join(d, 'tasks.json'), '{"version":1,"tasks":[{"id":"a1","code":"DEV-1","title":"t","description":"","referent":"Ann","statusId":"todo","priorityId":"high","createdAt":"2026-01-01T10:00:00","updatedAt":"2026-01-02T10:00:00","dueDate":"2026-02-01","reminders":2,"lastReminderAt":"2026-01-03T10:00:00","completedAt":null,"score":50}]}');
  const a = new App(new FileStore(d, { lock: false })); await a.init();
  assert.equal(a.state.tasks.length, 1); assert.equal(a.state.tasks[0].code, 'DEV-1'); assert.equal(a.state.tasks[0].reminders, 2);
  assert.equal(a.state.tasks[0].link, '');
});

// ------------------------------------------------------------------ data folder switch / merge
test('Product: data folder switch protects existing data, copies current data, and persists the choice', async () => {
  const mk = (n) => path.join(tempDir('nexora-' + n + '-'), 'data');
  const source = mk('source'); const target = mk('cloud'); const existing = mk('existing'); const merge = mk('merge');
  const ptr = testPointer();
  const clock = makeClock();
  const open = async (dir, opts = {}) => { const a = new App(new FileStore(dir, { lock: false, ...opts }), { clock: clock.fn }); await a.init(); return a; };
  const replaceId = async (a, task, newId) => {
    const old = task.id; task.id = newId;
    for (const e of a.state.history.filter((x) => x.taskId === old)) e.taskId = newId;
    await a.saveTasks(); await a.saveHistory();
  };

  await open(target);
  const ex = await open(existing); await ex.addTask(newIn('EXIST-1', 'Task gia presente nella destinazione'));

  const mg = await open(merge);
  mg.state.settings.statuses.push({ id: 'shared-status', name: 'Status B', color: '#3B82F6', isClosed: false });
  mg.state.settings.priorities.push({ id: 'shared-priority', name: 'Priority B', value: 5, color: '#3B82F6' });
  mg.state.settings.referents.push({ id: 'shared-owner', name: 'Owner B' });
  mg.state.settings.projects.push({ id: 'shared-project', name: 'Project B' });
  mg.state.settings.clients.push({ id: 'shared-client', name: 'Client B' });
  await mg.saveSettings();
  const tB = await mg.addTask(newIn('MERGE-COLLISION', 'Task B', null, 'shared-priority', 'shared-status', 'Owner B'));
  tB.project = 'Project B'; tB.client = 'Client B';
  await replaceId(mg, tB, 'shared-task-id');

  // the application under test works on `source`, with the throw-away pointer and a fake application folder
  const fakeApp = path.join(tempDir('nexora-fakeapp-'), 'app');
  const store = new FileStore(source, { lock: true, pointer: ptr, appRoot: fakeApp });
  assert.ok(store.acquire());
  const app = new App(store, { clock: clock.fn }); await app.init();
  app.state.settings.statuses.push({ id: 'shared-status', name: 'Status A', color: '#10B981', isClosed: false, scoreValue: 7 });
  app.state.settings.priorities.push({ id: 'shared-priority', name: 'Priority A', value: 6, color: '#10B981' });
  app.state.settings.referents.push({ id: 'shared-owner', name: 'Owner A' });
  app.state.settings.projects.push({ id: 'shared-project', name: 'Project A' });
  app.state.settings.clients.push({ id: 'shared-client', name: 'Client A' });
  app.state.settings.language = 'it';
  convertDefaultNames(app.state.settings, 'it');
  await app.saveSettings();
  const tA = await app.addTask(newIn('MERGE-COLLISION', 'Task A', null, 'shared-priority', 'shared-status', 'Owner A'));
  tA.project = 'Project A'; tA.client = 'Client A';
  await replaceId(app, tA, 'shared-task-id');
  const sourceCount = app.state.tasks.length;
  const S = () => app.state;
  try {
    assert.ok(await app.switchDataDirectory(merge, 'Merge'));
    assert.equal(S().tasks.length, sourceCount + 1, 'merge did not combine tasks from both folders');
    const taskA = S().tasks.find((x) => x.title === 'Task A'); const taskB = S().tasks.find((x) => x.title === 'Task B');
    assert.ok(taskA && taskB, 'tasks from both folders missing after merge');
    assert.notEqual(taskA.id, taskB.id, 'task ID collision was not resolved');
    assert.notEqual(taskA.code, taskB.code, 'code collision was not resolved');
    assert.equal(S().settings.statuses.length, 7, 'default statuses were duplicated across languages');
    assert.equal(S().settings.priorities.length, 6, 'default priorities were duplicated across languages');
    assert.equal(app.getStatusById(taskA.statusId).name, 'Status A', 'source task status ID was not remapped');
    assert.equal(app.getStatusById(taskA.statusId).scoreValue, 7, 'the status weight was lost in the merge');
    assert.equal(getStatusScoreValue(taskB.statusId, S().settings.statuses), 10, 'a status without weight must stay at 10 after the merge');
    assert.equal(app.getStatusById(taskB.statusId).name, 'Status B', 'destination task status changed');
    assert.equal(app.getPriorityById(taskA.priorityId).name, 'Priority A', 'source task priority ID was not remapped');
    assert.equal(app.getPriorityById(taskB.priorityId).name, 'Priority B', 'destination task priority changed');
    for (const [k, n] of [['referents', 'Owner'], ['projects', 'Project'], ['clients', 'Client']]) {
      assert.ok(S().settings[k].some((x) => x.name === n + ' A'), `source ${n} missing after merge`);
      assert.ok(S().settings[k].some((x) => x.name === n + ' B'), `destination ${n} missing after merge`);
    }
    assert.equal(taskA.client, 'Client A', 'source task client lost in merge'); assert.equal(taskB.client, 'Client B', 'destination task client lost in merge');
    assert.equal(taskA.project, 'Project A', 'source task project lost in merge'); assert.equal(taskB.project, 'Project B', 'destination task project lost in merge');
    assert.ok(S().history.some((x) => x.taskId === taskA.id), 'source task history was not remapped');
    assert.ok(S().history.some((x) => x.taskId === taskB.id), 'destination task history missing');
    assert.ok(fs.readdirSync(merge).some((f) => f.startsWith('Nexora-data-backup-')), 'destination data was not backed up before merge');
    assert.ok(fs.existsSync(path.join(source, 'tasks.json')), 'source data was moved or deleted by merge');
    assert.ok(await app.switchDataDirectory(source, 'Keep'));

    assert.ok(await app.switchDataDirectory(target, 'Overwrite'));
    assert.equal(store.dataPath, target);
    assert.equal(S().tasks.length, sourceCount);
    assert.ok(fs.existsSync(path.join(source, 'tasks.json')), 'source data was moved or deleted');
    assert.ok(fs.existsSync(path.join(target, 'tasks.json')));
    assert.ok(fs.readdirSync(target, { withFileTypes: true }).some((e) => e.isDirectory() && e.name.startsWith('Nexora-data-backup-')), 'previous destination data not backed up');
    assert.equal(await ptr.get(), target, 'selected folder not persisted');
    assert.ok(await app.switchDataDirectory(existing, 'Keep'));
    assert.equal(S().tasks.length, 1, 'without copy, destination data should be loaded as-is');
    assert.equal(S().tasks[0].code, 'EXIST-1');
    assert.ok(await app.switchDataDirectory(source, 'Keep'));
    assert.equal(store.dataPath, source);
    assert.equal(await ptr.get(), source);
    // folder rules
    assert.equal(await app.switchDataDirectory(source, 'Keep'), false, 'switching to the current folder must be a no-op');
    await reject(() => app.switchDataDirectory(path.join(source, 'inside'), 'Keep'), 'a folder inside the current one was accepted');
    await reject(() => app.switchDataDirectory(path.dirname(source), 'Keep'), 'a folder above the current one was accepted');
    await reject(() => app.switchDataDirectory(path.join(fakeApp, 'Data'), 'Keep'), 'a folder inside the application folder was accepted');
  } finally { store.close(); }
});

test('Product: a folder in use by another instance cannot be selected', async () => {
  const src = path.join(tempDir('nexora-s-'), 'd'); const busy = path.join(tempDir('nexora-b-'), 'd');
  const store = new FileStore(src, { lock: true, pointer: testPointer() });
  assert.ok(store.acquire());
  const app = new App(store); await app.init();
  fs.mkdirSync(busy, { recursive: true }); fs.writeFileSync(path.join(busy, '.nexora.lock'), String(process.ppid));
  try {
    await reject(() => app.switchDataDirectory(busy, 'Keep'));
    assert.equal(store.dataPath, src, 'storage moved although the folder is in use');
  } finally { store.close(); }
});

test('Product: branding assets exist and the ICO has the 6 required resolutions', () => {
  const dir = path.join(root, 'renderer', 'assets', 'branding');
  for (const f of ['nexora-logo.svg', 'nexora-logo.png', 'nexora-logo-white.png', 'nexora-symbol.svg', 'nexora-symbol.png', 'nexora-icon.ico', 'nexora-icon.png', 'nexora-splash.png']) {
    assert.ok(fs.existsSync(path.join(dir, f)) && fs.statSync(path.join(dir, f)).size > 500, `missing/empty ${f}`);
  }
  const b = fs.readFileSync(path.join(dir, 'nexora-icon.ico'));
  assert.equal(b.readUInt16LE(2), 1, 'not an ICO');
  const n = b.readUInt16LE(4); const dims = [];
  for (let i = 0; i < n; i++) { const w = b[6 + 16 * i]; dims.push(w === 0 ? 256 : w); }
  for (const need of [16, 32, 48, 64, 128, 256]) assert.ok(dims.includes(need), `ICO lacks ${need} px (has ${dims.join(',')})`);
});

// ------------------------------------------------------------------ Language
const prefs = (extra = {}) => ({ theme: 'dark', dateFormat: 'dd/MM/yyyy', codePrefix: 'TSK', userName: '', maxBackups: 30, language: 'en', ...extra });

test('Language: default language is English, with English default names', async () => {
  const { app } = await makeApp();
  assert.equal(app.state.settings.language, 'en');
  assert.equal(app.getStatusById('todo').name, 'To do'); assert.equal(app.getPriorityById('urgent').name, 'Urgent');
  setLanguage('en');
  assert.equal(t('Task created'), 'Task created');
});

test('Language: switching to Italian: texts, default names, culture and persistence', async () => {
  const { app } = await makeApp();
  await app.setAppPreferences(prefs({ language: 'it' }));
  setLanguage('it');
  assert.equal(t('Task created'), 'Task creato');
  assert.equal(t('Task {0} deleted', 'X1'), 'Task X1 eliminato');
  assert.equal(app.getStatusById('todo').name, 'Da fare'); assert.equal(app.getPriorityById('urgent').name, 'Urgente');
  assert.equal(formatDueHint(today, today), 'oggi');
  await app.reload();
  assert.equal(app.state.settings.language, 'it'); assert.equal(app.getStatusById('todo').name, 'Da fare');
  setLanguage('en');
});

test('Language: startup and background preferences persist and default safely', async () => {
  const requests = []; let failNext = false;
  const { app, dir } = await makeApp();
  app.system = { setOpenAtLogin: async (v) => { if (failNext) throw new Error('startup registration failed'); requests.push(v); } };
  const read = () => JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
  await app.setAppPreferences(prefs({ openOnStartup: false, hideOnClose: true }));
  assert.ok(!app.state.settings.openOnStartup, 'automatic startup still enabled');
  assert.ok(app.state.settings.hideOnClose, 'hide on close not saved');
  assert.equal(requests.length, 1);
  assert.ok(!requests[0], 'startup disable not propagated to the system');
  await app.setAppPreferences(prefs({ openOnStartup: false, hideOnClose: true }));
  assert.equal(requests.length, 1, 'unchanged save rewrote the startup registration');
  await app.reload();
  assert.ok(!app.state.settings.openOnStartup, 'automatic startup not persisted');
  assert.ok(app.state.settings.hideOnClose, 'hide on close not persisted');
  await app.setAppPreferences(prefs({ openOnStartup: false, hideOnClose: false }));
  await app.reload();
  assert.ok(!app.state.settings.openOnStartup, 'disabled startup does not persist after reload');
  assert.ok(!app.state.settings.hideOnClose, 'disabled background does not persist after reload');
  const saved = read();
  assert.ok(!saved.openOnStartup && !saved.hideOnClose, 'disabled preferences not saved in JSON');
  await app.setAppPreferences(prefs({ openOnStartup: true, hideOnClose: true }));
  assert.equal(requests.length, 2);
  assert.ok(requests[1], 'startup activation not propagated to the system');
  failNext = true;
  await reject(() => app.setAppPreferences(prefs({ openOnStartup: false, hideOnClose: false })), 'startup registration failure was not surfaced');
  await app.reload();
  assert.ok(!app.state.settings.openOnStartup && !app.state.settings.hideOnClose, 'startup registration failure discarded saved preferences');
});

test('Language: custom status names are not renamed by a language change', async () => {
  const { app } = await makeApp();
  await app.updateStatus('doing', 'Mio stato', '#3B82F6', false);
  await app.setAppPreferences(prefs({ language: 'en' }));
  setLanguage('en');
  assert.equal(app.getStatusById('doing').name, 'Mio stato'); assert.equal(app.getStatusById('todo').name, 'To do');
  await reject(() => app.setAppPreferences(prefs({ language: 'xx' })), 'invalid language accepted');
});

test('Language: legacy settings without language migrate to English default names', async () => {
  const { app, dir } = await makeApp();
  fs.writeFileSync(path.join(dir, 'settings.json'), '{"openOnStartup":true,"hideOnClose":false,"statuses":[{"id":"todo","name":"Da fare","color":"#6B7280","isClosed":false},{"id":"done","name":"Completato","color":"#10B981","isClosed":true}],"priorities":[{"id":"low","name":"Bassa","value":1,"color":"#6B7280"}]}');
  await app.reload();
  assert.equal(app.getStatusById('todo').name, 'To do'); assert.equal(app.getPriorityById('low').name, 'Low');
  assert.ok(app.state.settings.openOnStartup, 'legacy automatic startup not default true');
  assert.ok(app.state.settings.hideOnClose, 'legacy false preference not migrated to the new default');
  assert.equal(app.state.settings.preferencesVersion, 2);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
  assert.ok(saved.hideOnClose, 'migrated preference not saved to disk');
});
