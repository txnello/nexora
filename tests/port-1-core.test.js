// Port of Tests/Run-Tests.ps1, part 1 (lines 30-343): first launch, CRUD, scoring, reminders, statuses, priorities, status weights.
// Test names and assertions follow the PowerShell file one by one. Sleeps are replaced by a controllable clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeApp, newIn, startOfToday, addDays, cleanupTemp, tempDir } from './helpers.js';
import { getDefaultSettings, getNormalizedWeights } from '../renderer/core/config.js';
import { getDeadlineFactor, getReminderFactor, getAgeFactor, getPriorityFactor, getScoreBreakdown, getTaskScore, getStatusScoreValue } from '../renderer/core/priority.js';
import { testTaskLink } from '../renderer/core/tasks.js';
import { t } from '../renderer/core/i18n.js';
import { formatIsoDate, formatIsoDateTime } from '../renderer/core/utils.js';
import { FileStore } from '../lib/storage.js';
import { App } from '../renderer/core/app.js';

test.after(cleanupTemp);
const today = startOfToday();
let ctx; // shared application, like $script:State in the PowerShell file
const S = getDefaultSettings();
const app = () => ctx.app;
const reject = (fn, msg) => assert.rejects(Promise.resolve().then(fn), undefined, msg);

test('First launch and persistence: first launch without files creates settings/tasks/history with defaults', async () => {
  ctx = await makeApp();
  const st = app().state;
  assert.equal(st.tasks.length, 0);
  assert.equal(st.settings.statuses.length, 5);
  assert.equal(st.settings.priorities.length, 4);
  assert.equal(st.settings.language, 'en', 'the default language must be English');
  assert.equal(st.settings.theme, 'dark', 'the default theme must be dark');
  assert.ok(st.settings.openOnStartup, 'automatic startup not enabled by default');
  assert.ok(st.settings.hideOnClose, 'hide on close not enabled by default');
  assert.equal(st.settings.preferencesVersion, 2);
  for (const f of ['tasks.json', 'settings.json', 'history.json']) assert.ok(fs.existsSync(path.join(ctx.dir, f)), 'missing ' + f);
  assert.equal(st.warnings.length, 0);
});

test('Creation: create a valid task', async () => {
  const tk = await app().addTask(newIn('DEV-1024', 'Primo task', addDays(today, 3)));
  assert.equal(tk.code, 'DEV-1024'); assert.equal(app().state.tasks.length, 1);
  assert.ok(tk.score !== null && tk.score !== undefined, 'score not calculated');
});

test('Creation: validation: empty title/code, duplicate code, invalid status', async () => {
  await reject(() => app().addTask(newIn('X-1', '')));
  await reject(() => app().addTask(newIn('', 'T')));
  await reject(() => app().addTask(newIn('dev-1024', 'dup')), 'duplicate code (case-insensitive) accepted');
  await reject(() => app().addTask(newIn('X-2', 'T', null, 'medium', 'inesistente')));
  await reject(() => app().addTask(newIn('bad code!', 'T')));
  assert.equal(app().state.tasks.length, 1);
});

test('Creation: progressive automatic code', async () => {
  const c = app().getNextTaskCode(); assert.equal(c, 'TSK-1001');
  await app().addTask(newIn(c, 'Auto'));
  assert.equal(app().getNextTaskCode(), 'TSK-1002');
});

test('Creation: edit task: fields, history, modified date', async () => {
  let tk = app().getTaskById(app().state.tasks[0].id);
  const old = tk.updatedAt; ctx.clock.advance(1100);
  await app().updateTask(tk.id, newIn('DEV-1024', 'Titolo nuovo', addDays(today, 1), 'high', 'doing', 'Bruno'));
  tk = app().getTaskById(tk.id);
  assert.equal(tk.title, 'Titolo nuovo'); assert.equal(tk.referent, 'Bruno'); assert.equal(tk.statusId, 'doing');
  assert.ok(tk.updatedAt > old, 'updatedAt not updated');
  const h = app().getTaskHistory(tk.id);
  assert.ok(h.filter((x) => x.type === 'stato').length >= 1, 'missing history entry for the status');
});

test('Creation: duplicate task', async () => {
  const src = app().state.tasks[0];
  const c = await app().copyTask(src.id);
  assert.notEqual(c.id, src.id); assert.notEqual(c.code, src.code); assert.equal(c.reminders, 0);
  assert.ok(c.title.endsWith('(copy)'));
});

test('Creation: multiple duplication preserves data and generates unique codes', async () => {
  const sources = [app().state.tasks[0], app().state.tasks[1]];
  const copies = await app().copyTasks([sources[0].id, sources[1].id]);
  assert.equal(copies.length, 2);
  assert.ok(copies[0].id !== sources[0].id && copies[1].id !== sources[1].id);
  assert.notEqual(copies[0].code, copies[1].code);
  assert.equal(copies[0].title, t('{0} (copy)', sources[0].title));
  assert.equal(copies[1].description, sources[1].description);
  assert.equal(copies[0].reminders, 0); assert.equal(copies[1].reminders, 0);
  await reject(() => app().copyTasks([sources[0].id]));
});

test('Creation: optional link: validation, persistence, editing, status and duplication', async () => {
  const url = 'https://example.test/tasks/42?view=full';
  const tk = await app().addTask(newIn('LINK-1', 'Task con link', null, 'medium', 'todo', 'Anna', url));
  assert.equal(tk.link, url);
  assert.ok(testTaskLink(''));
  assert.ok(testTaskLink('http://example.test'));
  assert.ok(testTaskLink(url));
  assert.ok(!testTaskLink('javascript:alert(1)'));
  assert.ok(!testTaskLink('https://example.test/' + 'a'.repeat(2049)));
  await reject(() => app().addTask(newIn('LINK-2', 'Link non valido', null, 'medium', 'todo', 'Anna', 'javascript:alert(1)')));
  const input = newIn('LINK-1', 'Task con link', null, 'medium', 'doing', 'Anna');
  delete input.Link;
  await app().updateTask(tk.id, input);
  assert.equal(app().getTaskById(tk.id).link, url, 'update without Link must preserve the link');
  const copy = await app().copyTask(tk.id);
  assert.equal(copy.link, url);
  await app().reload();
  assert.equal(app().getTaskById(tk.id).link, url, 'link lost after JSON round-trip');
  await app().updateTask(tk.id, newIn('LINK-1', 'Task senza link', null, 'medium', 'doing', 'Anna'));
  assert.equal(app().getTaskById(tk.id).link, '');
});

test('Deletion: delete task (with safety snapshot)', async () => {
  const n = app().state.tasks.length; const id = app().state.tasks.at(-1).id;
  await app().removeTask(id);
  assert.equal(app().state.tasks.length, n - 1);
  assert.equal(app().getTaskById(id), null);
  assert.ok((await app().getSnapshots()).filter((x) => x.reason === 'pre-delete').length >= 1, 'missing snapshot');
});

test('Deletion: multiple deletion creates a single snapshot and preserves history', async () => {
  const copies = app().state.tasks.filter((x) => x.title.endsWith('(copy)')).slice(0, 2);
  assert.equal(copies.length, 2);
  const before = (await app().getSnapshots()).filter((x) => x.reason === 'pre-delete').length;
  ctx.clock.advance(5); // the snapshot file name carries milliseconds
  const removed = await app().removeTasks([copies[0].id, copies[1].id]);
  assert.equal(removed, 2);
  assert.ok(app().getTaskById(copies[0].id) === null && app().getTaskById(copies[1].id) === null);
  assert.equal((await app().getSnapshots()).filter((x) => x.reason === 'pre-delete').length, before + 1);
  const ids = [copies[0].id, copies[1].id];
  assert.equal(app().state.history.filter((x) => ids.includes(x.taskId) && x.type === 'eliminato').length, 2);
  await reject(() => app().removeTasks([app().state.tasks[0].id]));
});

test('Deletion: JSON save and reload (round-trip)', async () => {
  const fmt = (x) => `${x.id}|${x.code}|${x.title}|${x.dueDate}|${x.statusId}|${x.score}`;
  const before = app().state.tasks.map(fmt);
  await app().reload();
  const after = app().state.tasks.map(fmt);
  assert.equal(after.join(';'), before.join(';'));
});

// ------------------------------------------------------------------ Prioritization engine
test('Engine: normalized factors 0..100', () => {
  for (const d of [-30, -1, 0, 1, 7, 30, 365]) { const v = getDeadlineFactor(addDays(today, d), today, S.scoring); assert.ok(v >= 0 && v <= 100, `due date ${d} -> ${v}`); }
  for (const n of [0, 1, 5, 50]) { const v = getReminderFactor(n, S.scoring); assert.ok(v >= 0 && v <= 100); }
  for (const a of [0, 10, 90, 5000]) { const v = getAgeFactor(addDays(today, -a), today, S.scoring); assert.ok(v >= 0 && v <= 100); }
});

test('Engine: due date: overdue >= today > tomorrow > far; no due date = neutral', () => {
  const o = getDeadlineFactor(addDays(today, -3), today, S.scoring);
  const t0 = getDeadlineFactor(today, today, S.scoring);
  const t1 = getDeadlineFactor(addDays(today, 1), today, S.scoring);
  const t30 = getDeadlineFactor(addDays(today, 30), today, S.scoring);
  assert.ok(o >= t0 && t0 > t1 && t1 > t30, `${o} ${t0} ${t1} ${t30}`);
  assert.equal(o, 100); assert.ok(t0 >= 90);
  assert.equal(getDeadlineFactor(null, today, S.scoring), 40);
});

test('Engine: reminders: increasing, progressive (diminishing returns) and capped', () => {
  const a = Array.from({ length: 9 }, (_, i) => getReminderFactor(i, S.scoring));
  for (let i = 1; i < a.length; i++) assert.ok(a[i] > a[i - 1], 'not increasing at ' + i);
  assert.ok(a[1] - a[0] > a[8] - a[7], 'increments not decreasing');
  assert.ok(getReminderFactor(1000, S.scoring) <= 100);
});

test('Engine: age: grows and stops at the cap', () => {
  const x = getAgeFactor(addDays(today, -10), today, S.scoring);
  const y = getAgeFactor(addDays(today, -60), today, S.scoring);
  assert.ok(y > x);
  assert.equal(getAgeFactor(addDays(today, -90), today, S.scoring), 100);
  assert.equal(getAgeFactor(addDays(today, -900), today, S.scoring), 100);
});

test('Engine: manual priority: min=0, max=100, order respected', () => {
  const lv = S.priorities;
  assert.equal(getPriorityFactor('low', lv), 0); assert.equal(getPriorityFactor('urgent', lv), 100);
  assert.ok(getPriorityFactor('high', lv) > getPriorityFactor('medium', lv));
});

test('Engine: formula: score = weighted sum of factors', () => {
  const tk = { priorityId: 'high', dueDate: formatIsoDate(addDays(today, 2)), reminders: 2, createdAt: formatIsoDateTime(addDays(today, -30)) };
  const b = getScoreBreakdown(tk, S, today);
  const exp = (b.Priority * 35 + b.Deadline * 35 + b.Reminders * 20 + b.Age * 10) / 100;
  assert.ok(Math.abs(b.Total - exp) < 0.15, `${b.Total} vs ${exp}`);
});

test('Engine: manual priority alone does not determine the score', () => {
  const urg = { priorityId: 'urgent', dueDate: null, reminders: 0, createdAt: formatIsoDateTime(today) };
  const late = { priorityId: 'low', dueDate: formatIsoDate(addDays(today, -2)), reminders: 4, createdAt: formatIsoDateTime(addDays(today, -60)) };
  assert.ok(getTaskScore(late, S, today) > getTaskScore(urg, S, today), 'overdue+reminded task should outrank urgent without due date');
});

test('Engine: weights: sum always 100 after normalization', async () => {
  for (const set of [[35, 35, 20, 10], [1, 1, 1, 1], [50, 50, 50, 50], [0, 0, 0, 0], [33.3, 33.3, 33.3, 0.1], [100, 0, 0, 0]]) {
    const n = getNormalizedWeights(set); assert.equal(n.reduce((a, b) => a + b, 0), 100, set.join(','));
  }
  await app().setScoringWeights(10, 10, 10, 10);
  const w = app().state.settings.scoring.weights;
  assert.equal(w.priority + w.deadline + w.reminders + w.age, 100);
  await app().setScoringWeights(35, 35, 20, 10);
});

test('Engine: changing the weights changes the ranking', async () => {
  const a = await app().addTask(newIn('RK-1', 'solo priorita', null, 'urgent'));
  const b = await app().addTask(newIn('RK-2', 'solo scadenza', today, 'low'));
  await app().setScoringWeights(90, 4, 3, 3); const r1 = app().getTaskById(a.id).score - app().getTaskById(b.id).score;
  await app().setScoringWeights(4, 90, 3, 3); const r2 = app().getTaskById(a.id).score - app().getTaskById(b.id).score;
  assert.ok(r1 > 0 && r2 < 0, `${r1} / ${r2}`);
  await app().setScoringWeights(35, 35, 20, 10);
});

// ------------------------------------------------------------------ Reminders
test('Reminders: register reminder: counter, date, score, history', async () => {
  let tk = app().state.tasks[0]; const s0 = tk.score;
  await app().addReminder(tk.id); await app().addReminder(tk.id);
  tk = app().getTaskById(tk.id);
  assert.equal(tk.reminders, 2); assert.ok(tk.lastReminderAt); assert.ok(tk.score > s0);
  assert.equal(app().getTaskHistory(tk.id).filter((x) => x.type === 'sollecito').length, 2);
});

test('Reminders: undo last reminder', async () => {
  let tk = app().state.tasks[0];
  await app().undoReminder(tk.id); tk = app().getTaskById(tk.id);
  assert.equal(tk.reminders, 1);
  await app().undoReminder(tk.id); tk = app().getTaskById(tk.id);
  assert.equal(tk.reminders, 0); assert.equal(tk.lastReminderAt, null);
});

// ------------------------------------------------------------------ Custom statuses
test('Statuses: create, rename, recolor status', async () => {
  const s = await app().addStatus('In revisione', '#8B5CF6', false);
  assert.equal(app().state.settings.statuses.length, 6);
  await app().updateStatus(s.id, 'In review', '#06B6D4', false);
  assert.equal(app().getStatusById(s.id).name, 'In review');
  await reject(() => app().addStatus('in review'), 'duplicate name accepted');
  await reject(() => app().addStatus('x', 'rosso'), 'invalid color accepted');
});

test('Statuses: reorder statuses', async () => {
  const first = app().state.settings.statuses[0].id;
  await app().moveStatus(first, 1);
  assert.equal(app().state.settings.statuses[1].id, first);
  await app().moveStatus(first, -1);
  assert.equal(app().state.settings.statuses[0].id, first);
});

test('Statuses: completed status: excluded from ranking and open statistics', async () => {
  const tk = await app().addTask(newIn('CL-1', 'da chiudere', today, 'urgent'));
  assert.ok(app().getTaskById(tk.id).score !== null);
  const open0 = app().getDashboardStats().Open;
  await app().setTaskStatus(tk.id, 'done');
  const x = app().getTaskById(tk.id);
  assert.equal(x.score, null, 'completed task still has a score');
  assert.ok(x.completedAt);
  assert.equal(app().getDashboardStats().Open, open0 - 1);
  await reject(() => app().addReminder(x.id), 'reminder on a closed task accepted');
});

test('Statuses: configure which statuses are completed (changes counts)', async () => {
  const s = await app().addStatus('Archiviato', '#6B7280', false);
  const tk = await app().addTask(newIn('AR-1', 'arch', null, 'medium', s.id));
  const o = app().getDashboardStats().Open;
  await app().updateStatus(s.id, 'Archiviato', '#6B7280', true);
  assert.equal(app().getDashboardStats().Open, o - 1);
  assert.equal(app().getTaskById(tk.id).score, null);
  await app().updateStatus(s.id, 'Archiviato', '#6B7280', false);
  assert.equal(app().getDashboardStats().Open, o);
});

test('Statuses: delete a status in use: tasks are moved', async () => {
  const s = await app().addStatus('Temp', '#EAB308', false);
  const tk = await app().addTask(newIn('TM-1', 'tmp', null, 'medium', s.id));
  const r = await app().removeStatus(s.id);
  assert.equal(r.Moved, 1); assert.ok(app().getStatusById(app().getTaskById(tk.id).statusId));
});

test('Statuses: cannot delete/close the last open status', async () => {
  const open = app().state.settings.statuses.filter((x) => !x.isClosed);
  for (const x of open.slice(1)) await app().removeStatus(x.id);
  await reject(() => app().removeStatus(open[0].id));
  const o = app().getStatusById(open[0].id);
  await reject(() => app().updateStatus(o.id, o.name, o.color, true));
  // restore defaults for the subsequent tests
  app().state.settings.statuses = getDefaultSettings().statuses; await app().saveSettings();
  for (const tk of app().state.tasks) if (!app().getStatusById(tk.statusId)) tk.statusId = 'todo';
  await app().updateAllScoresAndSave();
});

// ------------------------------------------------------------------ Priority levels
test('Priority levels: create, edit, delete level (with reassignment)', async () => {
  const p = await app().addPriorityLevel('Critica', 5, '#DC2626');
  const tk = await app().addTask(newIn('PR-1', 'p', null, p.id));
  assert.equal(getPriorityFactor(p.id, app().state.settings.priorities), 100);
  await app().updatePriorityLevel(p.id, 'Critica!', 6, '#DC2626');
  const r = await app().removePriorityLevel(p.id);
  assert.equal(r.Moved, 1); assert.equal(app().getTaskById(tk.id).priorityId, 'urgent');
});

// ------------------------------------------------------------------ Status score weight
test('Status weight: a status weight scales the score; a missing weight counts as 10 and changes nothing', async () => {
  const tk = await app().addTask(newIn('SW-1', 'peso stato', addDays(today, 3), 'high', 'todo'));
  const base = app().getTaskById(tk.id).score;
  const defaults = { todo: 10, doing: 10, waiting: 7, blocked: 5, done: 10 };
  for (const [k, v] of Object.entries(defaults)) assert.equal(getStatusScoreValue(k, app().state.settings.statuses), v, `default weight of '${k}'`);
  const legacy = { id: 'x', name: 'x', color: '#000000', isClosed: false };
  assert.equal(getStatusScoreValue('x', [legacy]), 10, 'a status without weight must count as 10');
  const w = app().getStatusById('waiting'); const name = w.name; const color = w.color; const original = getStatusScoreValue('waiting', app().state.settings.statuses);
  try {
    await app().updateStatus('waiting', name, color, false, 5);
    await app().setTaskStatus(tk.id, 'waiting');
    const half = app().getTaskById(tk.id).score;
    assert.ok(Math.abs(half - base * 0.5) <= 0.11, `weight 5 should halve ${base}, found ${half}`);
    assert.equal(getScoreBreakdown(app().getTaskById(tk.id), app().state.settings, ctx.clock.fn()).StatusValue, 5);
    await app().updateStatus('waiting', name, color, false, 10);
    assert.equal(app().getTaskById(tk.id).score, base, 'weight 10 must give back the original score');
  } finally { await app().updateStatus('waiting', name, color, false, original); }
});

async function withFolder(name, files, body) {
  const d = path.join(ctx.dir, name); fs.mkdirSync(d, { recursive: true });
  for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(d, f), text);
  const other = new App(new FileStore(d, { lock: false }), { clock: ctx.clock.fn });
  await other.init();
  await body(other, d);
}

test('Status weight: files of older versions keep weight 10 on every status, including Waiting and Blocked', async () => {
  await withFolder('compat-old-statuses', {
    'settings.json': '{"version":1,"statuses":[{"id":"todo","name":"To do","color":"#6B7280","isClosed":false},{"id":"waiting","name":"Waiting","color":"#F59E0B","isClosed":false},{"id":"blocked","name":"Blocked","color":"#EF4444","isClosed":false},{"id":"done","name":"Done","color":"#10B981","isClosed":true}]}',
  }, async (o) => {
    for (const k of ['todo', 'waiting', 'blocked', 'done']) assert.equal(getStatusScoreValue(k, o.state.settings.statuses), 10, `an existing '${k}' status must stay at 10`);
  });
});

test('Status weight: validation, creation with a weight, edit, several statuses sharing one value, closed status stays unranked', async () => {
  await reject(() => app().addStatus('peso zero', '#111111', false, 0), 'weight 0 accepted');
  await reject(() => app().addStatus('peso undici', '#111111', false, 11), 'weight 11 accepted');
  await reject(() => app().addStatus('peso decimale', '#111111', false, 5.5), 'a decimal weight was accepted');
  await reject(() => app().addStatus('peso testo', '#111111', false, 'abc'), 'a text weight was accepted');
  const a = await app().addStatus('Committed test', '#123456', false, 6);
  const b = await app().addStatus('Planned test', '#654321', false, 6);
  try {
    assert.equal(app().getStatusById(a.id).scoreValue, 6); assert.equal(app().getStatusById(b.id).scoreValue, 6);
    assert.equal((await app().addStatus('Default weight test', '#222222', false)).scoreValue, 10, 'a new status must default to 10');
    await app().updateStatus(a.id, 'Committed test', '#123456', false, 3);
    assert.equal(getStatusScoreValue(a.id, app().state.settings.statuses), 3);
    await app().updateStatus(a.id, 'Committed test', '#123456', false); // no weight given: keeps the current one
    assert.equal(getStatusScoreValue(a.id, app().state.settings.statuses), 3, 'editing without a weight changed it');
    const tk = await app().addTask(newIn('SW-2', 'chiuso', null, 'high', 'done'));
    assert.equal(app().getTaskById(tk.id).score, null, 'a completed task must not be ranked');
    await app().reload();
    assert.equal(getStatusScoreValue(a.id, app().state.settings.statuses), 3, 'weight lost after reload');
  } finally {
    for (const s of app().state.settings.statuses.filter((x) => ['Committed test', 'Planned test', 'Default weight test'].includes(x.name))) await app().removeStatus(s.id);
  }
});

test('Status weight: settings files: statuses without a weight load as 10 and invalid weights are repaired', async () => {
  await withFolder('compat-weight', {
    'settings.json': '{"version":1,"statuses":[{"id":"todo","name":"To do","color":"#6B7280","isClosed":false},{"id":"a","name":"A","color":"#111111","isClosed":false,"scoreValue":99},{"id":"b","name":"B","color":"#222222","isClosed":false,"scoreValue":0},{"id":"c","name":"C","color":"#333333","isClosed":false,"scoreValue":"abc"},{"id":"d","name":"D","color":"#444444","isClosed":false,"scoreValue":4}]}',
  }, async (o) => {
    assert.equal(o.getStatusById('todo').scoreValue, 10, 'a status without weight must load as 10');
    assert.equal(o.getStatusById('a').scoreValue, 10); assert.equal(o.getStatusById('b').scoreValue, 1);
    assert.equal(o.getStatusById('c').scoreValue, 10); assert.equal(o.getStatusById('d').scoreValue, 4);
  });
});
