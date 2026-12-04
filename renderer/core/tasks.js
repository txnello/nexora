// tasks.js - pure task/to-do/Today helpers (port of the non-persistent parts of Tasks.ps1).
// Everything here works on plain objects and never touches storage; app.js adds the state changes + saving.
import { t, nameCollator } from './i18n.js';
import {
  newId, toArray, getProp, hasProp, str, parseBoolText, tryParseInt, isPlainObject, eqi, lc,
  formatIsoDate, formatIsoDateTime, psSort, psSortUnique, compareValues,
} from './utils.js';
import { testStatusClosed, testTaskUrgent, testTaskOverdue } from './priority.js';
import { repairFolderField } from './folders.js';

export const TODO_MAX_ITEMS = 100;
export const TODO_MAX_LENGTH = 200;

/** Test-TaskLink: empty is valid; otherwise an absolute http(s) URL with a host, at most 2048 characters. */
export function testTaskLink(link) {
  const value = str(link).trim();
  if (value === '') return true;
  if (value.length > 2048) return false;
  // .NET Uri.TryCreate needs "scheme://host"; the WHATWG URL parser is more lenient ("http:x", "http:///x" are repaired), so check the shape first
  if (!/^https?:\/\/[^/\\?#\s]/i.test(value)) return false;
  let u;
  try { u = new URL(value); } catch { return false; }
  return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.trim() !== '';
}

/** To-do items as { id, text, done }: blank dropped, trimmed, capped, unique ids, at most 100. Never null. */
export function convertToTodoList(raw) {
  const out = [];
  const seen = new Set();
  for (const x of toArray(raw)) {
    if (!isPlainObject(x)) continue;
    let text = str(getProp(x, 'text', '')).trim();
    if (text === '') continue;
    if (text.length > TODO_MAX_LENGTH) text = text.substring(0, TODO_MAX_LENGTH);
    let id = str(getProp(x, 'id', ''));
    if (id === '' || seen.has(lc(id))) id = newId();
    seen.add(lc(id));
    const rawDone = getProp(x, 'done', false);
    const done = typeof rawDone === 'boolean' ? rawDone : parseBoolText(rawDone);
    out.push({ id, text, done });
    if (out.length >= TODO_MAX_ITEMS) break;
  }
  return out;
}

/** Done / total to-dos of a task (0/0 when it has none). */
export function getTodoCounts(task) {
  const items = toArray(getProp(task, 'todos', null)).filter(Boolean);
  return { Done: items.filter((x) => x.done).length, Total: items.length };
}

export function getTodoSignature(items) {
  return toArray(items).map((x) => `${x.id}|${x.done ? 1 : 0}|${x.text}`).join('\n');
}

/** Repair-Tasks: validates the tasks read from disk. Increments settings.nextCodeNumber for tasks without a code. */
export function repairTasks(raw, settings, now = new Date()) {
  const list = [];
  const ids = new Set();
  const codes = new Set();
  const firstOpen = (settings.statuses.find((s) => !s.isClosed) || {}).id;
  const midPrio = psSort(settings.priorities, (a, b) => compareValues(Number(a.value), Number(b.value)));
  const defPrio = midPrio[Math.floor((midPrio.length - 1) / 2)].id;
  const nowText = formatIsoDateTime(now);
  for (const r of toArray(raw)) {
    if (!isPlainObject(r)) continue;
    let id = str(getProp(r, 'id', ''));
    if (id === '' || ids.has(lc(id))) id = newId();
    ids.add(lc(id));
    let title = str(getProp(r, 'title', '')).trim();
    if (title === '') title = t('(untitled)');
    let code = str(getProp(r, 'code', '')).trim();
    if (code === '') { code = `${settings.codePrefix}-${settings.nextCodeNumber}`; settings.nextCodeNumber++; }
    const base = code;
    let k = 2;
    while (codes.has(lc(code))) { code = `${base}-${k}`; k++; }
    codes.add(lc(code));
    let stId = str(getProp(r, 'statusId', ''));
    if (!settings.statuses.some((s) => eqi(s.id, stId))) stId = firstOpen;
    let prId = str(getProp(r, 'priorityId', ''));
    if (!settings.priorities.some((p) => eqi(p.id, prId))) prId = defPrio;
    let created = formatIsoDateTime(getProp(r, 'createdAt', null));
    if (!created) created = nowText;
    let updated = formatIsoDateTime(getProp(r, 'updatedAt', null));
    if (!updated) updated = created;
    let rem = tryParseInt(getProp(r, 'reminders', 0));
    if (rem === null || rem < 0) rem = 0;
    let link = str(getProp(r, 'link', '')).trim();
    if (!testTaskLink(link)) link = '';
    const todos = convertToTodoList(getProp(r, 'todos', null));
    list.push({
      id,
      code,
      title,
      description: str(getProp(r, 'description', '')),
      referent: str(getProp(r, 'referent', '')).trim(),
      project: str(getProp(r, 'project', '')).trim(),
      client: str(getProp(r, 'client', '')).trim(),
      link,
      folder: repairFolderField(getProp(r, 'folder', '')), // name of the linked project folder ('' = none); new in 2.1.0, older versions ignore it
      todos,
      statusId: stId,
      priorityId: prId,
      createdAt: created,
      updatedAt: updated,
      dueDate: formatIsoDate(getProp(r, 'dueDate', null)),
      reminders: rem,
      lastReminderAt: formatIsoDateTime(getProp(r, 'lastReminderAt', null)),
      completedAt: formatIsoDateTime(getProp(r, 'completedAt', null)),
      score: null,
    });
  }
  return list;
}

export function repairHistory(raw) {
  const list = [];
  for (const r of toArray(raw)) {
    if (!isPlainObject(r)) continue;
    const at = formatIsoDateTime(getProp(r, 'at', null));
    if (!at) continue;
    list.push({
      id: str(getProp(r, 'id', newId())),
      taskId: str(getProp(r, 'taskId', '')),
      code: str(getProp(r, 'code', '')),
      at,
      type: str(getProp(r, 'type', 'modificato')),
      text: str(getProp(r, 'text', '')),
    });
  }
  return list;
}

// ------------------------------------------------------------------ Lookups

export const getTaskById = (state, id) => state.tasks.find((x) => eqi(x.id, id)) ?? null;
export const getStatusById = (state, id) => state.settings.statuses.find((x) => eqi(x.id, id)) ?? null;
export const getPriorityById = (state, id) => state.settings.priorities.find((x) => eqi(x.id, id)) ?? null;
export const getReferentById = (state, id) => state.settings.referents.find((x) => eqi(x.id, id)) ?? null;
export const getProjectById = (state, id) => state.settings.projects.find((x) => eqi(x.id, id)) ?? null;
export const getClientById = (state, id) => state.settings.clients.find((x) => eqi(x.id, id)) ?? null;

/** Sort-Object -Unique of strings: culture-aware, case-insensitive; the first spelling of equal names is kept. */
function sortUniqueNames(names) {
  const col = nameCollator();
  return psSortUnique(names, (a, b) => col.compare(a, b));
}

function listNames(settingsList, tasks, field) {
  const names = settingsList.map((x) => String(x.name));
  for (const name of tasks.map((x) => x[field]).filter(Boolean)) {
    if (!names.some((n) => eqi(n, name))) names.push(String(name));
  }
  return sortUniqueNames(names);
}

export const getReferents = (state) => listNames(state.settings.referents, state.tasks, 'referent');
export const getProjects = (state) => listNames(state.settings.projects, state.tasks, 'project');
export const getClients = (state) => listNames(state.settings.clients, state.tasks, 'client');

export function getDashboardStats(state, today = new Date()) {
  const s = state.settings;
  let open = 0, urgent = 0, overdue = 0, done = 0;
  for (const task of state.tasks) {
    if (testStatusClosed(task.statusId, s.statuses)) { done++; continue; }
    open++;
    if (testTaskUrgent(task, s)) urgent++;
    if (testTaskOverdue(task, s, today)) overdue++;
  }
  return { Open: open, Urgent: urgent, Overdue: overdue, Completed: done, Total: state.tasks.length };
}

// ------------------------------------------------------------------ Codes

export function getNextTaskCode(state) {
  const s = state.settings;
  const pre = s.codePrefix;
  let max = Math.trunc(Number(s.nextCodeNumber)) - 1;
  const re = new RegExp('^' + pre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '-(\\d+)$', 'i');
  for (const task of state.tasks) {
    const m = re.exec(task.code);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n <= 2147483647 && n > max) max = n;
    }
  }
  let n = max + 1;
  while (state.tasks.some((x) => eqi(x.code, `${pre}-${n}`))) n++;
  return `${pre}-${n}`;
}

// ------------------------------------------------------------------ Validation

const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9_\-./]{0,24}$/;
export const isValidTaskCode = (code) => CODE_RE.test(code);

/** Test-TaskInput: list of error messages for a task input ({ Code, Title, Description, Referent, ... }). */
export function testTaskInput(state, input, exceptId = '') {
  const err = [];
  const code = str(getProp(input, 'Code', '')).trim();
  if (code === '') err.push(t('The code is required.'));
  else if (!CODE_RE.test(code)) err.push(t('The code may contain letters, numbers and - _ . / (max 25 characters).'));
  else if (state.tasks.some((x) => !eqi(x.id, exceptId) && eqi(x.code, code))) err.push(t('The code "{0}" is already used by another task.', code));
  const title = str(getProp(input, 'Title', '')).trim();
  if (title === '') err.push(t('The title is required.'));
  else if (title.length > 200) err.push(t('The title cannot exceed 200 characters.'));
  if (str(getProp(input, 'Referent', '')).trim().length > 80) err.push(t('The owner cannot exceed 80 characters.'));
  if (str(getProp(input, 'Project', '')).trim().length > 80) err.push(t('The project cannot exceed 80 characters.'));
  if (str(getProp(input, 'Client', '')).trim().length > 80) err.push(t('The client cannot exceed 80 characters.'));
  if (str(getProp(input, 'Description', '')).length > 10000) err.push(t('The description is too long (max 10000 characters).'));
  if (!testTaskLink(str(getProp(input, 'Link', '')))) err.push(t('The link must be an absolute HTTP or HTTPS URL no longer than 2048 characters.'));
  if (hasProp(input, 'Todos')) {
    const todoItems = toArray(input.Todos ?? input.todos).filter((x) => x !== null && x !== undefined);
    if (todoItems.length > TODO_MAX_ITEMS) err.push(t('A task can have at most {0} to-dos.', TODO_MAX_ITEMS));
    if (todoItems.some((x) => str(getProp(x, 'text', '')).trim().length > TODO_MAX_LENGTH)) err.push(t('A to-do cannot exceed {0} characters.', TODO_MAX_LENGTH));
  }
  if (!getStatusById(state, str(getProp(input, 'StatusId', '')))) err.push(t('Select a valid status.'));
  if (!getPriorityById(state, str(getProp(input, 'PriorityId', '')))) err.push(t('Select a valid priority level.'));
  return err;
}

export function getDefaultTaskInput(state) {
  const s = state.settings;
  const pr = psSort(s.priorities, (a, b) => compareValues(Number(a.value), Number(b.value)));
  return {
    Code: getNextTaskCode(state), Title: '', Description: '', Referent: s.userName, Project: '', Client: '', Link: '',
    StatusId: (s.statuses.find((x) => !x.isClosed) || {}).id,
    PriorityId: pr[Math.floor((pr.length - 1) / 2)].id,
    DueDate: null,
  };
}

// ------------------------------------------------------------------ Today's to-dos
// state.today = { rollDate, items }, stored in tasks.json next to the tasks. An item is standalone ({ text, done }) or LINKED
// to a task to-do ({ taskId, todoId }): a linked item stores no text and no done flag, both are read from the task's to-do.

export const getTodayKey = (now = new Date()) => formatIsoDate(now);

function safeBool(v) {
  return typeof v === 'boolean' ? v : parseBoolText(v);
}

/** Normalizes the raw 'today' block of tasks.json (null for files written before this feature). Never null. */
export function convertToTodayState(raw, now = new Date()) {
  const items = [];
  const seenIds = new Set();
  const seenLinks = new Set();
  for (const x of toArray(getProp(raw, 'items', []))) {
    if (!isPlainObject(x)) continue;
    let taskId = str(getProp(x, 'taskId', ''));
    let todoId = str(getProp(x, 'todoId', ''));
    const linked = taskId !== '' && todoId !== '';
    let text = str(getProp(x, 'text', '')).trim();
    if (linked) {
      text = '';
      const key = lc(`${taskId}|${todoId}`);
      if (seenLinks.has(key)) continue;
      seenLinks.add(key);
    } else {
      if (text === '') continue;
      if (text.length > TODO_MAX_LENGTH) text = text.substring(0, TODO_MAX_LENGTH);
      taskId = ''; todoId = '';
    }
    let id = str(getProp(x, 'id', ''));
    if (id === '' || seenIds.has(lc(id))) id = newId();
    seenIds.add(lc(id));
    items.push({
      id, text, taskId, todoId,
      done: !linked && safeBool(getProp(x, 'done', false)),
      archived: safeBool(getProp(x, 'archived', false)),
      addedAt: formatIsoDateTime(getProp(x, 'addedAt', null)),
      archivedAt: formatIsoDateTime(getProp(x, 'archivedAt', null)),
    });
  }
  let rollDate = formatIsoDate(getProp(raw, 'rollDate', null));
  if (!rollDate) rollDate = getTodayKey(now);
  return { rollDate, items };
}

/** Current text / done flag of an item; null for a linked item whose task or to-do no longer exists. */
export function resolveTodayItem(state, item) {
  if (item.taskId) {
    const task = getTaskById(state, item.taskId);
    if (!task) return null;
    const todo = toArray(getProp(task, 'todos', null)).find((x) => x && eqi(x.id, item.todoId));
    if (!todo) return null;
    return { Item: item, Text: str(todo.text), Done: !!todo.done, Task: task, TaskClosed: testStatusClosed(task.statusId, state.settings.statuses), Linked: true };
  }
  return { Item: item, Text: str(item.text), Done: !!item.done, Task: null, TaskClosed: false, Linked: false };
}

/**
 * Keeps the linked items consistent with the tasks: they disappear (from Today AND Archived) when their task is completed or
 * deleted or their to-do was removed, and an archived item whose to-do got completed is dropped from Archived.
 * Returns true if something was removed.
 */
export function syncTodayItems(state) {
  const today = state.today;
  if (!today) return false;
  const drop = [];
  for (const i of today.items) {
    if (!i.taskId) continue;
    const r = resolveTodayItem(state, i);
    if (r === null || r.TaskClosed || (i.archived && r.Done)) drop.push(i);
  }
  for (const i of drop) today.items.splice(today.items.indexOf(i), 1);
  return drop.length > 0;
}

/** New day: completed items are deleted, the others move to Archived. Returns true if a roll happened (caller saves). */
export function rollToday(state, now = new Date()) {
  const today = state.today;
  if (!today) return false;
  const key = getTodayKey(now);
  if (str(today.rollDate) >= key) return false;
  syncTodayItems(state);
  const stamp = formatIsoDateTime(now);
  const drop = [];
  for (const i of today.items) {
    if (i.archived) continue;
    const r = resolveTodayItem(state, i);
    if (r === null || r.Done) drop.push(i);
    else { i.archived = true; i.archivedAt = stamp; }
  }
  for (const i of drop) today.items.splice(today.items.indexOf(i), 1);
  today.rollDate = key;
  return true;
}

/** Resolved items of one list ('today' or 'archived') in stored order; unresolved items are skipped. */
export function getTodayItems(state, list = 'today') {
  const wantArchived = list === 'archived';
  const out = [];
  for (const i of state.today.items) {
    if (!!i.archived !== wantArchived) continue;
    const r = resolveTodayItem(state, i);
    if (r) out.push(r);
  }
  return out;
}

/** To-dos that can be added to Today from the tasks: open, in an open task, not already in Today. Sorted by task code. */
export function getEligibleTodos(state) {
  const inToday = new Set();
  for (const i of state.today.items) if (i.taskId && !i.archived) inToday.add(lc(`${i.taskId}|${i.todoId}`));
  const col = nameCollator();
  const tasks = psSort(state.tasks, (a, b) => col.compare(a.code, b.code));
  const out = [];
  for (const task of tasks) {
    if (testStatusClosed(task.statusId, state.settings.statuses)) continue;
    for (const todo of toArray(getProp(task, 'todos', null))) {
      if (!todo || todo.done || inToday.has(lc(`${task.id}|${todo.id}`))) continue;
      out.push({ Task: task, Todo: todo });
    }
  }
  return out;
}

/** Moves the element with id `id` to the place of `targetId` (after it when dragging down, before it when dragging up). */
export function moveListItemById(list, id, targetId) {
  let from = -1, to = -1;
  for (let k = 0; k < list.length; k++) {
    if (eqi(list[k].id, id)) from = k;
    if (eqi(list[k].id, targetId)) to = k;
  }
  if (from < 0 || to < 0 || from === to) return false;
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item);
  return true;
}

export { testStatusClosed };
