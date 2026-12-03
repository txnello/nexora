// Port of Tests/Run-Tests.ps1, part 2 (lines 373-702): Complete action, first-run name, bulk actions, to-do lists and Today's to-dos.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeApp, newIn, startOfToday, addDays, cleanupTemp } from './helpers.js';
import { FileStore } from '../lib/storage.js';
import { App } from '../renderer/core/app.js';
import { mergeAppData } from '../renderer/core/merge.js';
import * as T from '../renderer/core/tasks.js';
import { formatIsoDate } from '../renderer/core/utils.js';

test.after(cleanupTemp);
const today = startOfToday();
let ctx;
const app = () => ctx.app;
const reject = (fn, msg) => assert.rejects(Promise.resolve().then(fn), undefined, msg);
const todo = (id, text, done = false) => ({ id, text, done });
const pair = (task, todoId) => ({ taskId: task.id, todoId });
const texts = (list) => list.map((x) => x.Text);

test('setup', async () => { ctx = await makeApp(); });

// ------------------------------------------------------------------ First-run name
test('First-run name: the name is required: asked while it is empty, empty or too long names are rejected, and the name survives a reload', async () => {
  const oldName = app().state.settings.userName;
  try {
    app().state.settings.userName = '';
    assert.ok(app().testUserNamePromptNeeded(), 'the question is expected while there is no name');
    await reject(() => app().setUserNameFromPrompt('   '), 'an empty name was accepted');
    await reject(() => app().setUserNameFromPrompt('x'.repeat(81)), 'a name over 80 characters was accepted');
    await app().setUserNameFromPrompt('  Mario Rossi ');
    assert.equal(app().state.settings.userName, 'Mario Rossi');
    await app().reload();
    assert.equal(app().state.settings.userName, 'Mario Rossi', 'name lost after reload');
    assert.ok(!app().testUserNamePromptNeeded(), 'asked again although a name is saved');
  } finally { app().state.settings.userName = oldName; await app().saveSettings(); }
});

test('First-run name: settings of older versions without a name are asked for it; settings with a name are not', async () => {
  const d = path.join(ctx.dir, 'compat-name'); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'settings.json'), '{"version":1,"language":"en","codePrefix":"TSK","nextCodeNumber":1001,"userName":""}');
  const o = new App(new FileStore(d, { lock: false }), { clock: ctx.clock.fn }); await o.init();
  assert.ok(o.testUserNamePromptNeeded(), 'old settings without a name must be asked for it');
  fs.writeFileSync(path.join(d, 'settings.json'), '{"version":1,"language":"en","codePrefix":"TSK","nextCodeNumber":1001,"userName":"Ann"}');
  await o.reload();
  assert.ok(!o.testUserNamePromptNeeded(), 'a user who already has a name must not be asked');
  assert.equal(o.state.settings.userName, 'Ann');
});

// ------------------------------------------------------------------ Complete action
test('Complete action: moves a task straight to Done with completion date, history and no ranking score', async () => {
  const inp = newIn('CMP-1', 'da completare'); inp.Project = 'Pj-Complete'; inp.Client = 'Cl-Complete';
  const tk = await app().addTask(inp);
  assert.ok(app().getTaskById(tk.id).score !== null, 'an open task should be ranked');
  await app().completeTask(tk.id);
  const x = app().getTaskById(tk.id);
  assert.equal(x.statusId, 'done');
  assert.ok(x.completedAt, 'completion date missing');
  assert.equal(x.score, null, 'a completed task is still ranked');
  assert.equal(x.project, 'Pj-Complete', 'completing cleared the project');
  assert.equal(x.client, 'Cl-Complete', 'completing cleared the client');
  assert.ok(app().state.history.some((h) => h.taskId === tk.id && h.type === 'stato'), 'status change not logged');
});

test('Complete action: on an already completed task changes nothing', async () => {
  const tk = await app().addTask(newIn('CMP-2', 'gia completato', null, 'medium', 'done'));
  const when = app().getTaskById(tk.id).completedAt;
  const entries = app().state.history.filter((h) => h.taskId === tk.id).length;
  await app().completeTask(tk.id);
  assert.equal(app().getTaskById(tk.id).completedAt, when, 'completion date was overwritten');
  assert.equal(app().state.history.filter((h) => h.taskId === tk.id).length, entries, 'a history entry was added');
});

test('Complete action: picks the default Done status, falls back to another closed status and fails clearly when none exists', async () => {
  const doneName = app().getStatusById('done').name; const doneColor = app().getStatusById('done').color;
  const archived = await app().addStatus('Archived test', '#888888', true);
  try {
    assert.equal(app().getDoneStatus().id, 'done', 'the default Done status must win while it is closed');
    await app().updateStatus('done', doneName, doneColor, false); // Done is no longer a closed status
    assert.equal(app().getDoneStatus().id, archived.id, 'no fallback to the other closed status');
    const tk = await app().addTask(newIn('CMP-3', 'fallback'));
    await app().completeTask(tk.id);
    assert.equal(app().getTaskById(tk.id).statusId, archived.id);
    await app().updateStatus(archived.id, 'Archived test', '#888888', false); // no closed status left
    assert.equal(app().getDoneStatus(), null, 'a closed status was found');
    const t2 = await app().addTask(newIn('CMP-4', 'nessuno stato chiuso'));
    await reject(() => app().completeTask(t2.id), 'completing without a closed status did not fail');
    assert.equal(app().getTaskById(t2.id).statusId, 'todo', 'the task changed despite the failure');
  } finally {
    await app().updateStatus('done', doneName, doneColor, true);
    if (app().getStatusById(archived.id)) await app().removeStatus(archived.id);
  }
});

// ------------------------------------------------------------------ Bulk Complete and Reminder
test('Bulk Complete and Reminder: bulk Complete closes every open task and skips the closed ones', async () => {
  const a = await app().addTask(newIn('BLK-1', 'bulk uno')); const b = await app().addTask(newIn('BLK-2', 'bulk due'));
  const c = await app().addTask(newIn('BLK-3', 'bulk chiuso', null, 'medium', 'done'));
  const done = await app().completeTasks([a.id, b.id, c.id]);
  assert.equal(done.length, 2, 'only the two open tasks should be completed');
  assert.equal(app().getTaskById(a.id).statusId, 'done');
  assert.equal(app().getTaskById(b.id).statusId, 'done');
  assert.ok(app().getTaskById(b.id).completedAt, 'completion date missing');
  await reject(() => app().completeTasks([a.id]), 'a single id must be refused');
  await reject(() => app().completeTasks([a.id, 'missing-id']), 'an unknown id must be refused');
});

test('Bulk Complete and Reminder: bulk Reminder logs one reminder per open task, skips closed ones and changes nothing on bad input', async () => {
  const a = await app().addTask(newIn('BLK-4', 'sollecito uno')); const b = await app().addTask(newIn('BLK-5', 'sollecito due'));
  const c = await app().addTask(newIn('BLK-6', 'sollecito chiuso', null, 'medium', 'done'));
  const logged = await app().addReminders([a.id, b.id, c.id]);
  assert.equal(logged.length, 2, 'only the two open tasks should get a reminder');
  assert.equal(Number(app().getTaskById(a.id).reminders), 1);
  assert.equal(Number(app().getTaskById(b.id).reminders), 1);
  assert.equal(Number(app().getTaskById(c.id).reminders), 0, 'a closed task received a reminder');
  assert.ok(app().state.history.some((h) => h.taskId === b.id && h.type === 'sollecito'), 'reminder not logged in history');
  await reject(() => app().addReminders([a.id, 'missing-id']), 'an unknown id must be refused');
  assert.equal(Number(app().getTaskById(a.id).reminders), 1, 'a failed bulk call changed a task');
});

// ------------------------------------------------------------------ To-do list
test('To-do list: a task without to-dos has an empty list and counts 0/0', async () => {
  const tk = await app().addTask(newIn('TD-1', 'senza todo'));
  const c = T.getTodoCounts(app().getTaskById(tk.id));
  assert.equal(c.Total, 0); assert.equal(c.Done, 0);
  assert.equal(app().getTaskById(tk.id).todos.length, 0, 'a new task must start with no to-dos');
});

test('To-do list: to-dos are trimmed, blank ones dropped, ids made unique, and counted', async () => {
  const inp = newIn('TD-2', 'con todo');
  inp.Todos = [todo('', '  uno  '), todo('x', 'due', true), { id: 'x', text: 'tre', done: 'true' }, todo('y', '   ')];
  const tk = await app().addTask(inp);
  const list = app().getTaskById(tk.id).todos;
  assert.equal(list.length, 3, 'the blank to-do must be dropped');
  assert.equal(list[0].text, 'uno', 'text not trimmed');
  assert.equal(new Set(list.map((x) => x.id)).size, 3, 'ids must be unique');
  assert.equal(T.getTodoCounts(app().getTaskById(tk.id)).Done, 2, 'done flags (bool and "true" text) not read');
  assert.equal(T.getTodoCounts(app().getTaskById(tk.id)).Total, 3);
});

test('To-do list: editing a task keeps the to-dos unless the input has Todos; a status change keeps them too', async () => {
  const inp = newIn('TD-3', 'modifica'); inp.Todos = [todo('a', 'uno')];
  const tk = await app().addTask(inp);
  const edit = newIn('TD-3', 'modifica titolo');
  await app().updateTask(tk.id, edit);
  assert.equal(T.getTodoCounts(app().getTaskById(tk.id)).Total, 1, 'an input without Todos cleared the to-dos');
  await app().setTaskStatus(tk.id, 'waiting');
  assert.equal(T.getTodoCounts(app().getTaskById(tk.id)).Total, 1, 'a status change cleared the to-dos');
  edit.Todos = [todo('a', 'uno', true), todo('b', 'due')];
  await app().updateTask(tk.id, edit);
  const c = T.getTodoCounts(app().getTaskById(tk.id));
  assert.equal(c.Total, 2); assert.equal(c.Done, 1);
  assert.ok(app().state.history.some((h) => h.taskId === tk.id && h.text.includes('1/2')), 'to-do change not logged in history');
  edit.Todos = [];
  await app().updateTask(tk.id, edit);
  assert.equal(T.getTodoCounts(app().getTaskById(tk.id)).Total, 0, 'an empty Todos list must clear them');
});

test('To-do list: to-do limits are enforced', async () => {
  const inp = newIn('TD-4', 'limiti');
  inp.Todos = Array.from({ length: T.TODO_MAX_ITEMS + 1 }, (_, i) => todo('i' + (i + 1), 'voce ' + (i + 1)));
  await reject(() => app().addTask(inp), 'too many to-dos accepted');
  inp.Todos = [todo('l', 'x'.repeat(T.TODO_MAX_LENGTH + 1))];
  await reject(() => app().addTask(inp), 'an over-long to-do accepted');
});

test('To-do list: duplicating a task copies the to-do texts, all unchecked', async () => {
  const inp = newIn('TD-5', 'origine'); inp.Todos = [todo('a', 'uno', true), todo('b', 'due', true)];
  const tk = await app().addTask(inp);
  const c = await app().copyTask(tk.id);
  const copy = app().getTaskById(c.id);
  assert.equal(T.getTodoCounts(copy).Total, 2); assert.equal(T.getTodoCounts(copy).Done, 0, 'the copy must start unchecked');
  assert.equal(T.getTodoCounts(app().getTaskById(tk.id)).Done, 2, 'the original changed');
});

test('To-do list: to-dos survive a save and reload, and old files without them load cleanly', async () => {
  const inp = newIn('TD-6', 'disco'); inp.Todos = [todo('a', 'uno', true), todo('b', 'due')];
  const tk = await app().addTask(inp);
  const one = await app().addTask(newIn('TD-7', 'una sola'));
  await app().updateTask(one.id, { ...newIn('TD-7', 'una sola'), Todos: [todo('z', 'solo')] });
  await app().reload();
  const c = T.getTodoCounts(app().getTaskById(tk.id));
  assert.equal(c.Total, 2); assert.equal(c.Done, 1);
  assert.equal(app().getTaskById(one.id).todos.length, 1, 'a single to-do must stay a list after reload');
  const legacy = JSON.parse('[{"id":"o1","code":"OLD-1","title":"vecchio","statusId":"todo","priorityId":"high","createdAt":"2026-01-01T10:00:00","updatedAt":"2026-01-01T10:00:00"}]');
  const fixed = T.repairTasks(legacy, app().state.settings, ctx.clock.fn());
  assert.equal(fixed[0].todos.length, 0, 'a task from an old file must have an empty to-do list');
  assert.equal(T.getTodoCounts(fixed[0]).Total, 0);
});

// ------------------------------------------------------------------ Today's to-dos
async function newTodoTask(code, textsList, status = 'todo') {
  const inp = newIn(code, 'task ' + code, null, 'medium', status);
  inp.Todos = textsList.map((x, i) => todo('t' + (i + 1), x));
  return app().addTask(inp);
}
function clearToday() { app().state.today.items.length = 0; app().state.today.rollDate = T.getTodayKey(ctx.clock.fn()); }
function moveTodayToYesterday() { app().state.today.rollDate = formatIsoDate(addDays(ctx.clock.fn(), -1)); }
const todayList = () => app().getTodayItems('today');
const archList = () => app().getTodayItems('archived');

test("Today: starts empty, a standalone to-do can be added, checked and removed", async () => {
  clearToday();
  assert.equal(todayList().length, 0);
  const i = await app().addTodayItem('  chiamare il fornitore  ');
  const list = todayList();
  assert.equal(list.length, 1); assert.equal(list[0].Text, 'chiamare il fornitore', 'text not trimmed'); assert.ok(!list[0].Linked);
  await reject(() => app().addTodayItem('   '), 'an empty to-do was accepted');
  await app().setTodayItemDone(i.id, true);
  assert.ok(todayList()[0].Done, 'done flag not stored');
  await app().removeTodayItem(i.id);
  assert.equal(todayList().length, 0);
});

test("Today: only open to-dos of open tasks can be picked, and one already in Today is not offered again", async () => {
  clearToday();
  const a = await newTodoTask('TDY-1', ['uno', 'due']);
  const b = await newTodoTask('TDY-2', ['tre'], 'done'); // completed task
  const inp = newIn('TDY-3', 'con voce completata'); inp.Todos = [todo('x', 'fatta', true), todo('y', 'aperta')];
  const c = await app().addTask(inp);
  const tx = app().getEligibleTodos().map((x) => x.Todo.text);
  assert.ok(tx.includes('uno') && tx.includes('due') && tx.includes('aperta'), 'open to-dos missing');
  assert.ok(!tx.includes('tre'), 'a to-do of a completed task was offered');
  assert.ok(!tx.includes('fatta'), 'a completed to-do was offered');
  assert.equal(await app().addTodayLinkedItems([pair(a, 't1')]), 1);
  assert.ok(!app().getEligibleTodos().some((x) => x.Task.id === a.id && x.Todo.id === 't1'), 'a to-do already in Today was offered again');
  assert.ok(app().getEligibleTodos().some((x) => x.Task.id === a.id && x.Todo.id === 't2'), 'the other to-do of the task must still be offered');
  assert.equal(await app().addTodayLinkedItems([pair(a, 't1')]), 0, 'adding twice must not duplicate');
  assert.equal(todayList().length, 1);
  await reject(() => app().addTodayLinkedItems([pair(b, 't1')]), 'a to-do of a completed task was added');
  await reject(() => app().addTodayLinkedItems([pair(c, 'x')]), 'a completed to-do was added');
});

test("Today: a linked to-do is not a copy: it stays in the task, and completing it in either place completes it in both", async () => {
  clearToday();
  const tk = await newTodoTask('TDY-4', ['uno', 'due']);
  await app().addTodayLinkedItems([pair(tk, 't1')]);
  assert.equal(app().getTaskById(tk.id).todos.length, 2, 'the to-do left its task');
  const item = todayList()[0];
  assert.equal(item.Text, 'uno'); assert.ok(item.Linked);
  await app().setTodayItemDone(item.Item.id, true);
  assert.ok(app().getTaskById(tk.id).todos.find((x) => x.id === 't1').done, 'completing in Today did not complete it in the task');
  assert.ok(app().state.history.some((h) => h.taskId === tk.id && h.text.includes('uno')), 'not logged in the task history');
  // and the other way: completing from the task is seen in Today
  await app().addTodayLinkedItems([pair(tk, 't2')]);
  const edit = newIn('TDY-4', 'task TDY-4');
  edit.Todos = [todo('t1', 'uno', true), todo('t2', 'due', true)];
  await app().updateTask(tk.id, edit);
  assert.ok(todayList().some((x) => x.Text === 'due' && x.Done), 'completing in the task did not show in Today');
  await app().setTodayItemDone(todayList().find((x) => x.Text === 'due').Item.id, false);
  assert.ok(!app().getTaskById(tk.id).todos.find((x) => x.id === 't2').done, 'reopening in Today did not reopen it in the task');
});

test("Today: at midnight completed items disappear and the others are archived (the linked to-do stays in its task)", async () => {
  clearToday();
  const tk = await newTodoTask('TDY-5', ['aperta', 'fatta']);
  await app().addTodayItem('standalone aperta'); const s2 = await app().addTodayItem('standalone fatta');
  await app().setTodayItemDone(s2.id, true);
  await app().addTodayLinkedItems([pair(tk, 't1'), pair(tk, 't2')]);
  const linkedDone = todayList().find((x) => x.Text === 'fatta');
  await app().setTodayItemDone(linkedDone.Item.id, true);
  assert.ok(!(await app().rollToday()), 'rolled over on the same day');
  moveTodayToYesterday();
  assert.ok(await app().rollToday(), 'no roll on a new day');
  assert.equal(todayList().length, 0, 'unfinished items stayed in Today');
  const arch = texts(archList());
  assert.equal(arch.length, 2, 'archived: ' + arch.join(', '));
  assert.ok(arch.includes('standalone aperta') && arch.includes('aperta'), 'unfinished items not archived');
  assert.ok(!(arch.includes('standalone fatta') || arch.includes('fatta')), 'a completed item was archived instead of removed');
  assert.equal(app().getTaskById(tk.id).todos.length, 2, 'the task lost a to-do at midnight');
  assert.ok(!(await app().rollToday()), 'rolled twice on the same day');
});

test("Today: archived items can be restored (one or all) and deleted (one or all); restored ones are archived again next midnight", async () => {
  clearToday();
  const tk = await newTodoTask('TDY-6', ['uno']);
  const a = await app().addTodayItem('a'); const b = await app().addTodayItem('b'); await app().addTodayItem('c');
  await app().addTodayLinkedItems([pair(tk, 't1')]);
  moveTodayToYesterday(); await app().rollToday();
  assert.equal(archList().length, 4);
  assert.equal(await app().restoreTodayItems([a.id]), 1);
  assert.equal(todayList().length, 1); assert.equal(archList().length, 3);
  assert.equal(await app().removeArchivedTodayItems([b.id]), 1);
  assert.equal(archList().length, 2);
  assert.equal(await app().restoreTodayItems(), 2, 'restore all');
  assert.equal(todayList().length, 3); assert.equal(archList().length, 0);
  moveTodayToYesterday(); await app().rollToday();
  assert.equal(archList().length, 3, 'restored items must be archived again at the next midnight');
  assert.equal(await app().removeArchivedTodayItems(), 3, 'delete all');
  assert.equal(archList().length, 0);
  assert.equal(app().getTaskById(tk.id).todos.length, 1, 'deleting an archived linked item deleted the to-do from its task');
  assert.equal(await app().restoreTodayItems(), 0);
});

test("Today: completing a to-do from its task removes it from Archived; completing the TASK removes all its to-dos from Today and Archived", async () => {
  clearToday();
  const tk = await newTodoTask('TDY-7', ['uno', 'due', 'tre']);
  await app().addTodayLinkedItems([pair(tk, 't1'), pair(tk, 't2')]);
  moveTodayToYesterday(); await app().rollToday();
  await app().addTodayLinkedItems([pair(tk, 't3')]); // one in Today, two in Archived
  assert.equal(archList().length, 2); assert.equal(todayList().length, 1);
  const edit = newIn('TDY-7', 'task TDY-7');
  edit.Todos = [todo('t1', 'uno', true), todo('t2', 'due'), todo('t3', 'tre')];
  await app().updateTask(tk.id, edit);
  assert.equal(archList().length, 1, 'a to-do completed from its task stayed in Archived');
  assert.equal(archList()[0].Text, 'due');
  assert.equal(app().getTaskById(tk.id).todos.length, 3, 'the to-dos must stay in the task');
  await app().completeTask(tk.id);
  assert.equal(todayList().length + archList().length, 0, 'the to-dos of a completed task are still in Today/Archived');
  assert.equal(app().state.today.items.length, 0, 'items left in the stored list');
});

test("Today: deleting a task or one of its to-dos removes the linked items", async () => {
  clearToday();
  const tk = await newTodoTask('TDY-8', ['uno', 'due']); const u = await newTodoTask('TDY-9', ['x']);
  await app().addTodayLinkedItems([pair(tk, 't1'), pair(tk, 't2'), pair(u, 't1')]);
  const edit = newIn('TDY-8', 'task TDY-8'); edit.Todos = [todo('t2', 'due')];
  await app().updateTask(tk.id, edit);
  assert.equal(todayList().length, 2, 'removing a to-do from its task must drop its link');
  await app().removeTask(u.id);
  assert.equal(todayList().length, 1, 'deleting a task must drop its links');
});

test("Today: reordering (drag & drop): an item takes the place of the one it is dropped on, and the order is stored", async () => {
  clearToday();
  const ids = [];
  for (const x of ['a', 'b', 'c', 'd']) ids.push((await app().addTodayItem(x)).id);
  const order = () => texts(todayList()).join('');
  await app().moveTodayItem(ids[0], ids[2]); assert.equal(order(), 'bcad', 'dragging down: the item must land after the target');
  await app().moveTodayItem(ids[3], ids[1]); assert.equal(order(), 'dbca', 'dragging up: the item must land before the target');
  await app().moveTodayItem(ids[3], ids[3]); await app().moveTodayItem(ids[3], 'unknown'); await app().moveTodayItem('unknown', ids[0]);
  assert.equal(order(), 'dbca', 'a drop on itself or on an unknown id must change nothing');
  await app().reload();
  assert.equal(order(), 'dbca', 'the order was not stored');
  const l = ['p', 'q', 'r'].map((id) => ({ id }));
  assert.ok(T.moveListItemById(l, 'p', 'r')); assert.equal(l.map((x) => x.id).join(''), 'qrp');
  assert.ok(!T.moveListItemById(l, 'p', 'p'));
});

test("Today: renaming a to-do from Today: standalone changes its text, a linked one renames the task's to-do (and the task's rename shows in Today)", async () => {
  clearToday();
  const tk = await newTodoTask('TDY-11', ['originale']);
  const s = await app().addTodayItem('a mano');
  await app().addTodayLinkedItems([pair(tk, 't1')]);
  await app().setTodayItemText(s.id, '  rinominata a mano  ');
  assert.equal(todayList().find((x) => !x.Linked).Text, 'rinominata a mano');
  const linked = todayList().find((x) => x.Linked);
  await app().setTodayItemText(linked.Item.id, 'rinominata da oggi');
  assert.equal(app().getTaskById(tk.id).todos[0].text, 'rinominata da oggi', 'the task to-do was not renamed');
  assert.ok(app().state.history.some((h) => h.taskId === tk.id && /originale.*rinominata da oggi/.test(h.text)), 'rename not logged in the task history');
  const edit = newIn('TDY-11', 'task TDY-11'); edit.Todos = [todo('t1', 'rinominata dal task')];
  await app().updateTask(tk.id, edit);
  assert.equal(todayList().find((x) => x.Linked).Text, 'rinominata dal task', "the task's rename did not show in Today");
  assert.equal(todayList().length, 2, 'the link must survive a rename');
  await reject(() => app().setTodayItemText(s.id, '   '), 'an empty name was accepted');
  await reject(() => app().setTodayItemText(s.id, 'x'.repeat(T.TODO_MAX_LENGTH + 1)), 'an over-long name was accepted');
  await reject(() => app().setTodayItemText('unknown', 'x'), 'unknown item accepted');
});

test("Today: survives a reload, a file without the field loads, and a merge keeps the links with the new task ids", async () => {
  clearToday();
  const tk = await newTodoTask('TDY-10', ['uno']);
  const s = await app().addTodayItem('standalone');
  await app().addTodayLinkedItems([pair(tk, 't1')]);
  moveTodayToYesterday(); await app().rollToday();
  await app().restoreTodayItems([s.id]);
  await app().reload();
  assert.equal(todayList().length, 1); assert.equal(archList().length, 1);
  assert.equal(archList()[0].Text, 'uno'); assert.ok(archList()[0].Linked);
  // an old file (no 'today' block) loads with an empty Today
  const old = path.join(ctx.dir, 'today-old'); fs.mkdirSync(old, { recursive: true });
  fs.writeFileSync(path.join(old, 'tasks.json'), '{"version":1,"tasks":[{"id":"o1","code":"OLD-1","title":"vecchio","statusId":"todo","priorityId":"high","createdAt":"2026-01-01T10:00:00","updatedAt":"2026-01-01T10:00:00"}]}');
  const oldApp = new App(new FileStore(old, { lock: false }), { clock: ctx.clock.fn }); await oldApp.init();
  assert.equal(oldApp.state.today.items.length, 0); assert.equal(oldApp.getTodayItems('today').length, 0);
  assert.equal(oldApp.state.today.rollDate, T.getTodayKey(ctx.clock.fn()), 'a missing rollDate must start at today (no spurious roll)');
  // merge: both folders have a task with the same id; the linked item must follow the renamed source task
  const dst = path.join(ctx.dir, 'today-merge-target'); fs.mkdirSync(dst, { recursive: true });
  fs.writeFileSync(path.join(dst, 'tasks.json'), '{"version":1,"tasks":[{"id":"same","code":"DST-1","title":"dest","statusId":"todo","priorityId":"high","createdAt":"2026-01-01T10:00:00","updatedAt":"2026-01-01T10:00:00","todos":[{"id":"d1","text":"dest voce","done":false}]}],"today":{"rollDate":"' + T.getTodayKey(ctx.clock.fn()) + '","items":[{"id":"i-dst","taskId":"same","todoId":"d1","archived":false},{"id":"i-same","text":"solo dest","archived":false}]}}');
  const dataSrc = path.join(ctx.dir, 'today-merge-source'); fs.mkdirSync(dataSrc, { recursive: true });
  const srcApp = new App(new FileStore(dataSrc, { lock: false }), { clock: ctx.clock.fn }); await srcApp.init();
  const inp = newIn('SRC-1', 'task SRC-1'); inp.Todos = [todo('t1', 'src voce')];
  const srcTask = await srcApp.addTask(inp); srcTask.id = 'same';
  srcApp.state.today.items.length = 0;
  srcApp.state.today.items.push({ id: 'i-same', text: '', taskId: 'same', todoId: 't1', done: false, archived: true, addedAt: null, archivedAt: null });
  const raw = await new FileStore(dst, { lock: false }).readFolderJson(dst);
  const merged = mergeAppData(raw, srcApp.state, ctx.clock.fn());
  const mDst = merged.tasks.find((x) => x.title === 'dest'); const mSrc = merged.tasks.find((x) => x.code === 'SRC-1');
  assert.notEqual(mDst.id, mSrc.id, 'task id collision not resolved');
  assert.equal(merged.today.items.length, 3, 'items from both folders expected');
  const fromSrc = merged.today.items.filter((x) => x.archived && x.taskId);
  assert.equal(fromSrc.length, 1);
  assert.equal(fromSrc[0].taskId, mSrc.id, 'the linked item did not follow the renamed task');
  assert.equal(merged.today.items.filter((x) => x.taskId === mDst.id).length, 1, 'destination link lost');
  assert.equal(new Set(merged.today.items.map((x) => x.id)).size, 3, 'item ids must stay unique after the merge');
});
