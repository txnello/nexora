// Port of Tests/Run-Tests.ps1, part 3 (lines 704-973): owners, projects, clients, old-version files, backup / restore / robustness, date format.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeApp, newIn, startOfToday, addDays, cleanupTemp } from './helpers.js';
import { FileStore } from '../lib/storage.js';
import { App } from '../renderer/core/app.js';
import { getDateFormats, formatAppDate, parseAppDate, formatDueHint } from '../renderer/core/config.js';
import { setLanguage } from '../renderer/core/i18n.js';

test.after(cleanupTemp);
const today = startOfToday();
let ctx;
const app = () => ctx.app;
const reject = (fn, msg) => assert.rejects(Promise.resolve().then(fn), undefined, msg);
const tasksFile = () => path.join(ctx.dir, 'tasks.json');
const byName = (list, name) => list.find((x) => x.name.toLowerCase() === name.toLowerCase());

async function otherFolder(name, files) {
  const d = path.join(ctx.dir, name); fs.mkdirSync(d, { recursive: true });
  for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(d, f), text);
  const o = new App(new FileStore(d, { lock: false }), { clock: ctx.clock.fn });
  await o.init();
  return o;
}

test('setup', async () => { ctx = await makeApp(); });

// ------------------------------------------------------------------ Custom owners
test('Owners: create, rename and reorder owner', async () => {
  const r = await app().addReferent('Mario Rossi');
  assert.ok(app().getReferentById(r.id) !== null);
  await app().updateReferent(r.id, 'Mario R.');
  assert.equal(app().getReferentById(r.id).name, 'Mario R.');
  await reject(() => app().addReferent('mario r.'), 'duplicate owner name accepted');
  const s = await app().addReferent('Anna Verdi');
  const beforeIndex = app().state.settings.referents.indexOf(s);
  await app().moveReferent(s.id, -1);
  if (beforeIndex > 0) assert.equal(app().state.settings.referents[beforeIndex - 1].id, s.id);
  else assert.equal(app().state.settings.referents[0].id, s.id);
});

test('Owners: renaming and deleting an owner updates the tasks', async () => {
  const r = await app().addReferent('Team Test');
  const tk = await app().addTask(newIn('RF-1', 'referente', null, 'medium', 'todo', 'Team Test'));
  await app().updateReferent(r.id, 'Team QA');
  assert.equal(app().getTaskById(tk.id).referent, 'Team QA');
  const removed = await app().removeReferent(r.id);
  assert.equal(removed.Moved, 1);
  assert.equal(app().getTaskById(tk.id).referent, removed.TargetName);
});

test('Owners: owners of existing tasks are imported into settings', async () => {
  await app().addTask(newIn('RF-2', 'legacy owner', null, 'medium', 'todo', 'Legacy Owner'));
  app().state.settings.referents = [];
  await app().saveSettings();
  await app().reload();
  assert.ok(byName(app().state.settings.referents, 'Legacy Owner'), 'legacy owner not imported');
});

// ------------------------------------------------------------------ Projects
test('Projects: create, rename, reorder and validate projects', async () => {
  const p = await app().addProject('Website');
  assert.ok(app().getProjectById(p.id) !== null);
  await app().updateProject(p.id, 'Website 2');
  assert.equal(app().getProjectById(p.id).name, 'Website 2');
  await reject(() => app().addProject('website 2'), 'duplicate project name accepted');
  await reject(() => app().addProject('   '), 'empty project name accepted');
  await reject(() => app().addProject('x'.repeat(81)), 'over-long project name accepted');
  const q = await app().addProject('Backoffice');
  const before = app().state.settings.projects.indexOf(q);
  await app().moveProject(q.id, -1);
  assert.equal(app().state.settings.projects.indexOf(q), before - 1);
});

test('Projects: a task keeps its project through create, edit, status change, duplicate and reload', async () => {
  await app().addProject('Roadmap');
  const inp = newIn('PJ-1', 'con progetto'); inp.Project = 'Roadmap';
  const tk = await app().addTask(inp);
  assert.equal(app().getTaskById(tk.id).project, 'Roadmap');
  await app().updateTask(tk.id, newIn('PJ-1', 'titolo cambiato')); // input WITHOUT the Project key (older callers)
  assert.equal(app().getTaskById(tk.id).project, 'Roadmap', 'editing without Project key cleared the project');
  await app().setTaskStatus(tk.id, 'doing');
  assert.equal(app().getTaskById(tk.id).project, 'Roadmap', 'status change cleared the project');
  const copy = await app().copyTask(tk.id);
  assert.equal(copy.project, 'Roadmap', 'duplicate lost the project');
  const in2 = newIn('PJ-1', 'titolo cambiato'); in2.Project = '';
  await app().updateTask(tk.id, in2);
  assert.equal(app().getTaskById(tk.id).project, '');
  assert.ok(app().state.history.some((h) => h.taskId === tk.id && h.text.includes('Roadmap')), 'project change not logged');
  const in3 = newIn('PJ-1', 'titolo cambiato'); in3.Project = 'Roadmap';
  await app().updateTask(tk.id, in3);
  await app().reload();
  assert.equal(app().getTaskById(tk.id).project, 'Roadmap', 'project lost after reload from disk');
  assert.match(fs.readFileSync(tasksFile(), 'utf8'), /"project"\s*:\s*"Roadmap"/, 'project not written to tasks.json');
  assert.ok(app().state.settings.projects.some((x) => x.name === 'Roadmap'), 'project not persisted in settings.json');
});

test('Projects: renaming a project updates its tasks; deleting it keeps the tasks and clears the project', async () => {
  const p = await app().addProject('Temp Project');
  const inp = newIn('PJ-2', 'task del progetto'); inp.Project = 'Temp Project';
  const tk = await app().addTask(inp);
  const count = app().state.tasks.length;
  await app().updateProject(p.id, 'Temp Renamed');
  assert.equal(app().getTaskById(tk.id).project, 'Temp Renamed');
  const removed = await app().removeProject(p.id);
  assert.equal(removed.Moved, 1);
  assert.equal(app().state.tasks.length, count, 'deleting a project deleted tasks');
  assert.equal(app().getTaskById(tk.id).project, '', 'task not moved to no project');
  assert.equal(app().getProjectById(p.id), null);
});

test('Projects: projects used by tasks but missing from settings are imported on load', async () => {
  const inp = newIn('PJ-3', 'progetto orfano'); inp.Project = 'Orphan Project';
  await app().addTask(inp);
  app().state.settings.projects = [];
  await app().saveSettings();
  await app().reload();
  assert.ok(byName(app().state.settings.projects, 'Orphan Project'), 'orphan project not imported');
});

// ------------------------------------------------------------------ Clients
test('Clients: create, rename, reorder and validate clients', async () => {
  const c = await app().addClient('Acme');
  assert.ok(app().getClientById(c.id) !== null);
  await app().updateClient(c.id, 'Acme Corp');
  assert.equal(app().getClientById(c.id).name, 'Acme Corp');
  await reject(() => app().addClient('acme corp'), 'duplicate client name accepted');
  await reject(() => app().addClient('   '), 'empty client name accepted');
  await reject(() => app().addClient('x'.repeat(81)), 'over-long client name accepted');
  const q = await app().addClient('Globex');
  const before = app().state.settings.clients.indexOf(q);
  await app().moveClient(q.id, -1);
  assert.equal(app().state.settings.clients.indexOf(q), before - 1);
  await app().addProject('Acme Corp'); // a client and a project may share a name: they are independent lists
});

test('Clients: client and project are independent and both survive edit, status change, duplicate and reload', async () => {
  const inp = newIn('CLI-1', 'con cliente e progetto'); inp.Client = 'Initech'; inp.Project = 'Migration';
  const tk = await app().addTask(inp);
  assert.equal(app().getTaskById(tk.id).client, 'Initech'); assert.equal(app().getTaskById(tk.id).project, 'Migration');
  await app().updateTask(tk.id, newIn('CLI-1', 'titolo cambiato')); // input WITHOUT Client / Project keys must not wipe them
  assert.equal(app().getTaskById(tk.id).client, 'Initech', 'editing without Client key cleared the client');
  assert.equal(app().getTaskById(tk.id).project, 'Migration', 'editing without Project key cleared the project');
  await app().setTaskStatus(tk.id, 'doing');
  assert.equal(app().getTaskById(tk.id).client, 'Initech', 'status change cleared the client');
  const copy = await app().copyTask(tk.id);
  assert.equal(copy.client, 'Initech', 'duplicate lost the client'); assert.equal(copy.project, 'Migration', 'duplicate lost the project');
  const in2 = newIn('CLI-1', 'titolo cambiato'); in2.Client = ''; in2.Project = 'Migration';
  await app().updateTask(tk.id, in2);
  assert.equal(app().getTaskById(tk.id).client, ''); assert.equal(app().getTaskById(tk.id).project, 'Migration');
  assert.ok(app().state.history.some((h) => h.taskId === tk.id && h.text.includes('Initech')), 'client change not logged');
  const in3 = newIn('CLI-1', 'titolo cambiato'); in3.Client = 'Initech'; in3.Project = 'Migration';
  await app().updateTask(tk.id, in3);
  await app().reload();
  assert.equal(app().getTaskById(tk.id).client, 'Initech', 'client lost after reload from disk');
  assert.match(fs.readFileSync(tasksFile(), 'utf8'), /"client"\s*:\s*"Initech"/, 'client not written to tasks.json');
  assert.ok(app().state.settings.clients.some((x) => x.name === 'Initech'), 'client not persisted in settings.json');
});

test('Clients: renaming a client updates its tasks; deleting it keeps the tasks and clears only the client', async () => {
  const c = await app().addClient('Temp Client');
  const inp = newIn('CLI-2', 'task del cliente'); inp.Client = 'Temp Client'; inp.Project = 'Keep Me';
  const tk = await app().addTask(inp);
  const count = app().state.tasks.length;
  await app().updateClient(c.id, 'Temp Renamed');
  assert.equal(app().getTaskById(tk.id).client, 'Temp Renamed');
  const removed = await app().removeClient(c.id);
  assert.equal(removed.Moved, 1);
  assert.equal(app().state.tasks.length, count, 'deleting a client deleted tasks');
  assert.equal(app().getTaskById(tk.id).client, '', 'task not moved to no client');
  assert.equal(app().getTaskById(tk.id).project, 'Keep Me', 'deleting a client touched the project');
  assert.equal(app().getClientById(c.id), null);
});

test('Clients: clients used by tasks but missing from settings are imported on load', async () => {
  const inp = newIn('CLI-3', 'cliente orfano'); inp.Client = 'Orphan Client';
  await app().addTask(inp);
  app().state.settings.clients = [];
  await app().saveSettings();
  await app().reload();
  assert.ok(byName(app().state.settings.clients, 'Orphan Client'), 'orphan client not imported');
});

test('Compatibility: files with projects but without clients (project-only version) load as "no client" and stay intact', async () => {
  const o = await otherFolder('compat-projects-only', {
    'settings.json': '{"version":1,"referents":[],"projects":[{"id":"pj1","name":"Alpha"}],"language":"en","codePrefix":"TSK","nextCodeNumber":1002}',
    'tasks.json': '{"version":1,"tasks":[{"id":"b1","code":"TSK-1001","title":"Solo progetto","description":"","referent":"","project":"Alpha","link":"","statusId":"todo","priorityId":"medium","createdAt":"2026-01-01T10:00:00","updatedAt":"2026-01-01T10:00:00","dueDate":null,"reminders":0,"lastReminderAt":null,"completedAt":null}]}',
  });
  const st = o.state;
  assert.equal(st.warnings.length, 0);
  assert.equal(String(st.tasks[0].client), '', 'task without client must be "no client"');
  assert.equal(st.tasks[0].project, 'Alpha', 'project lost');
  assert.equal(st.settings.clients.length, 0);
  assert.equal(st.settings.projects.length, 1);
});

test('Compatibility: files written by 1.0.4 (no project / projects keys) load as "no project" and stay intact', async () => {
  const oldSettings = '{"version":1,"referents":[{"id":"rf1","name":"Ann"}],"statuses":[{"id":"todo","name":"To do","color":"#6B7280","isClosed":false},{"id":"done","name":"Done","color":"#10B981","isClosed":true}],"priorities":[{"id":"high","name":"High","value":3,"color":"#F97316"}],"language":"it","theme":"light","dateFormat":"dd/MM/yyyy","codePrefix":"DEV","nextCodeNumber":1002,"userName":"Ann","maxBackups":30,"openOnStartup":true,"hideOnClose":true,"preferencesVersion":2}';
  const oldTasks = '{"version":1,"tasks":[{"id":"a1","code":"DEV-1","title":"Vecchio task","description":"d","referent":"Ann","link":"","statusId":"todo","priorityId":"high","createdAt":"2026-01-01T10:00:00","updatedAt":"2026-01-02T10:00:00","dueDate":"2026-02-01","reminders":2,"lastReminderAt":"2026-01-03T10:00:00","completedAt":null,"score":50}]}';
  try {
    const o = await otherFolder('compat104', { 'settings.json': oldSettings, 'tasks.json': oldTasks });
    const st = o.state;
    assert.equal(st.warnings.length, 0, 'warnings loading a 1.0.4 data folder');
    assert.equal(st.tasks.length, 1);
    assert.equal(String(st.tasks[0].project), '', 'task without project must be "no project"');
    assert.equal(st.settings.projects.length, 0, 'no projects expected in a 1.0.4 config');
    assert.equal(o.getProjects().length, 0);
    assert.equal(String(st.tasks[0].client), '', 'task without client must be "no client"');
    assert.equal(st.settings.clients.length, 0, 'no clients expected in a 1.0.4 config');
    assert.equal(o.getClients().length, 0);
    assert.equal(st.tasks[0].title, 'Vecchio task'); assert.equal(st.tasks[0].reminders, 2); assert.equal(st.tasks[0].referent, 'Ann');
    assert.equal(st.settings.userName, 'Ann'); assert.equal(st.settings.language, 'it'); assert.equal(st.settings.codePrefix, 'DEV');
    assert.equal(st.settings.referents.length, 1);
    // still fully usable: edit without Project, then add a project and assign it
    const inp = newIn('DEV-1', 'Vecchio task modificato', '2026-02-01', 'high', 'todo', 'Ann');
    inp.DueDate = new Date(2026, 1, 1);
    await o.updateTask(st.tasks[0].id, inp);
    assert.equal(String(o.getTaskById('a1').project), '');
    await o.addProject('Nuovo');
    inp.Project = 'Nuovo'; await o.updateTask('a1', inp);
    await o.reload();
    assert.equal(o.getTaskById('a1').project, 'Nuovo');
  } finally { setLanguage('en'); }
});

// ------------------------------------------------------------------ Backup, restore, robustness
test('Backup: full backup export and import (restore)', async () => {
  const n = app().state.tasks.length;
  const zip = path.join(ctx.dir, 'export-test.zip');
  await app().newSnapshot('manual', zip);
  assert.ok(fs.existsSync(zip));
  const id = app().state.tasks[0].id;
  await app().removeTask(id);
  assert.equal(app().state.tasks.length, n - 1);
  await app().restoreBackup(zip);
  assert.equal(app().state.tasks.length, n); assert.ok(app().getTaskById(id) !== null);
  assert.ok((await app().getSnapshots()).filter((x) => x.reason === 'pre-import').length >= 1, 'missing pre-import snapshot');
});

test('Backup: invalid archive import is rejected without touching data', async () => {
  const bad = path.join(ctx.dir, 'bad.zip'); fs.writeFileSync(bad, 'non sono uno zip');
  const n = app().state.tasks.length;
  await reject(() => app().restoreBackup(bad));
  await app().reload();
  assert.equal(app().state.tasks.length, n);
});

test('Backup: corrupt tasks.json: automatic restore from .bak with warning', async () => {
  const first = app().state.tasks[0];
  await app().updateTask(first.id, newIn(first.code, 'dopo-bak')); // creates a recent .bak
  const n = app().state.tasks.length;
  fs.writeFileSync(tasksFile(), '{ questo non e json');
  await app().reload();
  assert.ok(app().state.warnings.length >= 1, 'no warning');
  assert.equal(app().state.tasks.length, n);
  assert.ok(fs.readdirSync(path.join(ctx.dir, 'Backups')).filter((f) => f.startsWith('corrotto-')).length >= 1, 'corrupt file not kept');
});

test('Backup: missing files and empty JSON: the app restarts without errors', async () => {
  for (const f of ['tasks.json', 'tasks.json.bak', 'settings.json']) fs.rmSync(path.join(ctx.dir, f), { force: true });
  fs.writeFileSync(path.join(ctx.dir, 'history.json'), '');
  await app().reload();
  assert.equal(app().state.tasks.length, 0); assert.equal(app().state.settings.statuses.length, 5);
  assert.ok(fs.existsSync(tasksFile()));
});

test('Backup: inconsistent JSON data is repaired (nonexistent status/priority, dates, duplicates)', async () => {
  fs.writeFileSync(tasksFile(), '{"version":1,"tasks":[{"id":"a","code":"Z-1","title":"x","statusId":"boh","priorityId":"boh","createdAt":"non-una-data","dueDate":"2026-13-45","reminders":-4,"link":"javascript:alert(1)"},{"id":"a","code":"z-1","title":"y"}]}');
  await app().reload();
  const st = app().state;
  assert.equal(st.tasks.length, 2);
  assert.ok(app().getStatusById(st.tasks[0].statusId) !== null); assert.ok(app().getPriorityById(st.tasks[0].priorityId) !== null);
  assert.notEqual(st.tasks[0].id, st.tasks[1].id); assert.notEqual(st.tasks[0].code, st.tasks[1].code);
  assert.equal(st.tasks[0].reminders, 0); assert.equal(st.tasks[0].dueDate, null); assert.equal(st.tasks[0].link, '');
});

test('Backup: atomic write: no leftover .tmp file', () => {
  assert.equal(fs.readdirSync(ctx.dir).filter((f) => f.endsWith('.tmp')).length, 0);
});

test('Backup: snapshot cleanup: keeps the last N, never manual ones', async () => {
  for (let i = 0; i < 5; i++) { await app().newSnapshot('auto'); ctx.clock.advance(20); await new Promise((r) => setTimeout(r, 25)); }
  await app().newSnapshot('manual');
  await app().removeOldSnapshots(2);
  const all = await app().getSnapshots();
  assert.equal(all.filter((x) => x.reason !== 'manual').length, 2);
  assert.ok(all.filter((x) => x.reason === 'manual').length >= 1);
});

// ------------------------------------------------------------------ Date format
test('Date format: formatting and parsing in the configured format', () => {
  for (const f of getDateFormats()) {
    const s = { dateFormat: f };
    const txt = formatAppDate(new Date(2026, 2, 9), s);
    const back = parseAppDate(txt, s);
    assert.equal(back.getTime(), new Date(2026, 2, 9).getTime(), `format ${f} ('${txt}')`);
  }
  assert.equal(parseAppDate('pippo', null), null);
});

test('Date format: relative due-date hint', () => {
  setLanguage('en');
  assert.equal(formatDueHint(today, today), 'today'); assert.equal(formatDueHint(addDays(today, 1), today), 'tomorrow');
  assert.equal(formatDueHint(addDays(today, -3), today), 'overdue by 3 days'); assert.equal(formatDueHint(addDays(today, 5), today), 'in 5 days');
});
