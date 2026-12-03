// queries.js - view logic of the main window without any DOM (port of Ui.ps1: New-TaskRow, Get-VisibleRows, Set-GridSort,
// subtitle / empty-state rules, action-button rules). The renderer only draws what these functions return.
import { t, getLanguage, sortCollator } from './i18n.js';
import { getProp, str, eqi, parseDateValue, formatDatePattern, dateOnly, toArray, psSort, compareValues } from './utils.js';
import { testStatusClosed, testTaskUrgent, testTaskOverdue } from './priority.js';
import { formatAppDate, formatDueHint } from './config.js';
import { getTodoCounts } from './tasks.js';

export const VIEWS = ['dashboard', 'today', 'all', 'mine', 'byref', 'byproject', 'byclient', 'done', 'settings'];

export function getScoreColorHex(score, closed) {
  if (closed) return '#6B7280';
  if (score >= 70) return '#EF4444';
  if (score >= 50) return '#F59E0B';
  if (score >= 30) return '#6E7DFF';
  return '#6B7280';
}

/** '#RRGGBB' -> '#RRGGBBAA' (CSS) with the alpha of ConvertTo-TintHex (0x2E = 18%): badge background. */
export function tintHex(hex, alpha = '2E') {
  if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) return '#2B2B2B22';
  return hex + alpha;
}

const MAX_DATE = new Date(8640000000000000);
const MIN_DATE = new Date(-8640000000000000);

/** New-TaskRow */
export function buildTaskRow(task, ctx) {
  const s = ctx.settings;
  const stt = ctx.status.get(task.statusId.toLowerCase());
  const prr = ctx.prio.get(task.priorityId.toLowerCase());
  const closed = !!stt && !!stt.isClosed;
  const r = {};
  r.Id = task.id; r.Code = task.code; r.Title = task.title;
  r.Description = str(task.description).trim() === '' ? null : str(task.description);
  r.Link = str(task.link);
  const first = str(task.description).split(/\r?\n/).find((x) => x.trim() !== '');
  r.Snippet = first ? (first.length > 110 ? first.substring(0, 110) + '…' : first) : '';
  r.Referent = task.referent ? task.referent : '—';
  r.Project = task.project ? task.project : '—';
  r.Client = task.client ? task.client : '—';
  r.Group = ctx.view === 'byclient' ? (task.client ? task.client : t('(no client)'))
    : ctx.view === 'byproject' ? (task.project ? task.project : t('(no project)'))
      : (task.referent ? task.referent : t('(no owner)'));
  r.StatusName = stt.name; r.StatusColor = stt.color; r.StatusBg = tintHex(stt.color); r.StatusOrder = ctx.statusIdx.get(task.statusId.toLowerCase());
  r.PriorityName = prr.name; r.PriorityColor = prr.color; r.PriorityBg = tintHex(prr.color); r.PriorityValue = Number(prr.value);
  const due = parseDateValue(task.dueDate);
  if (due) {
    r.DueText = formatAppDate(due, s);
    r.DueHint = closed ? '' : formatDueHint(due, ctx.today);
    r.DueSort = dateOnly(due);
  } else { r.DueText = '—'; r.DueHint = ''; r.DueSort = MAX_DATE; }
  r.IsClosed = closed;
  r.IsOverdue = testTaskOverdue(task, s, ctx.today);
  r.IsUrgent = testTaskUrgent(task, s);
  const todo = getTodoCounts(task);
  if (todo.Total > 0) {
    r.TodoText = `${todo.Done}/${todo.Total}`;
    r.TodoSort = todo.Done / todo.Total;
    r.TodoTip = t('{0} of {1} to-dos completed', todo.Done, todo.Total);
  } else { r.TodoText = '—'; r.TodoSort = -1; r.TodoTip = null; }
  r.Reminders = Number(task.reminders);
  r.ReminderText = task.reminders > 0 ? String(task.reminders) : '—';
  const last = parseDateValue(task.lastReminderAt);
  r.ReminderTip = last ? t('Last reminder: ') + formatDatePattern(last, s.dateFormat + ' HH:mm', getLanguage()) : t('No reminders');
  if (closed || task.score === null || task.score === undefined) {
    r.ScoreValue = -1; r.ScoreBar = 0; r.ScoreText = '—'; r.ScoreColor = getScoreColorHex(0, true);
  } else {
    r.ScoreValue = Number(task.score); r.ScoreBar = Number(task.score);
    r.ScoreText = (getLanguage() === 'it' ? Number(task.score).toFixed(1).replace('.', ',') : Number(task.score).toFixed(1));
    r.ScoreColor = getScoreColorHex(Number(task.score), false);
  }
  r.ClosedRank = closed ? 1 : 0;
  const upd = parseDateValue(task.updatedAt);
  r.UpdatedSort = upd || MIN_DATE;
  const cmp = parseDateValue(task.completedAt);
  if (closed && cmp) { r.CompletedText = formatDatePattern(cmp, s.dateFormat + ' HH:mm', getLanguage()); r.CompletedSort = cmp; }
  else { r.CompletedText = '—'; r.CompletedSort = MIN_DATE; }
  r.RowState = closed ? 'closed' : r.IsOverdue ? 'overdue' : r.IsUrgent ? 'urgent' : 'normal';
  return r;
}

export function newRowContext(state, view, now = new Date()) {
  const s = state.settings;
  const ctx = { settings: s, today: now, view, status: new Map(), statusIdx: new Map(), prio: new Map() };
  s.statuses.forEach((x, i) => { ctx.status.set(x.id.toLowerCase(), x); ctx.statusIdx.set(x.id.toLowerCase(), i); });
  for (const p of s.priorities) ctx.prio.set(p.id.toLowerCase(), p);
  return ctx;
}

/**
 * Get-VisibleRows. filters: { status, priority, client, project, referent } (ids / names or null), query: search text, quick: '' | 'urgent' | 'overdue'.
 */
export function getVisibleRows(state, { view, quick = '', query = '', filters = {}, now = new Date() }) {
  const ctx = newRowContext(state, view, now);
  const s = ctx.settings;
  const q = String(query).trim().toLowerCase();
  const me = s.userName;
  const rows = [];
  for (const task of state.tasks) {
    const closed = testStatusClosed(task.statusId, s.statuses);
    let skip = false;
    switch (view) {
      case 'dashboard':
        if (closed) skip = true;
        else if (quick === 'urgent' && !testTaskUrgent(task, s)) skip = true;
        else if (quick === 'overdue' && !testTaskOverdue(task, s, now)) skip = true;
        break;
      case 'mine': if (!me || !eqi(task.referent, me)) skip = true; break;
      case 'byref': case 'byproject': case 'byclient': if (closed) skip = true; break;
      case 'done': if (!closed) skip = true; break;
      default: break;
    }
    if (skip) continue;
    if (filters.status && !eqi(task.statusId, filters.status)) continue;
    if (filters.priority && !eqi(task.priorityId, filters.priority)) continue;
    if (filters.referent && !eqi(task.referent, filters.referent)) continue;
    if (filters.project && !eqi(str(task.project), filters.project)) continue;
    if (filters.client && !eqi(str(task.client), filters.client)) continue;
    if (q) {
      const has = (v) => str(v).toLowerCase().includes(q);
      if (!has(task.code) && !has(task.title) && !has(task.referent) && !has(task.project) && !has(task.client)) continue;
    }
    rows.push(buildTaskRow(task, ctx));
  }
  return rows;
}

function cmpValues(a, b, col) {
  if (a instanceof Date || b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return col.compare(String(a), String(b));
}

/**
 * Set-GridSort: returns the rows sorted. `manual` = null (default ranking) or [{ p: property, d: 'asc'|'desc' }] set by the user
 * clicking column headers. Grouped views always sort by group first.
 */
export function sortRows(rows, { view, manual = null }) {
  const col = sortCollator();
  const grouped = view === 'byref' || view === 'byproject' || view === 'byclient';
  let desc;
  if (manual && manual.length > 0) {
    desc = manual.filter((x) => x.p !== 'Group');
    if (grouped) desc.unshift({ p: 'Group', d: 'asc' });
  } else if (view === 'done') {
    desc = [{ p: 'CompletedSort', d: 'desc' }, { p: 'UpdatedSort', d: 'desc' }];
  } else {
    desc = [];
    if (grouped) desc.push({ p: 'Group', d: 'asc' });
    desc.push({ p: 'ClosedRank', d: 'asc' }, { p: 'ScoreValue', d: 'desc' }, { p: 'DueSort', d: 'asc' }, { p: 'Code', d: 'asc' });
  }
  return rows.map((r, i) => [r, i]).sort((x, y) => {
    for (const d of desc) {
      const c = cmpValues(x[0][d.p], y[0][d.p], col);
      if (c !== 0) return d.d === 'desc' ? -c : c;
    }
    return x[1] - y[1];
  }).map((x) => x[0]);
}

/** The sort shown in the column headers: the property of the default sort when nothing was clicked. */
export function defaultSortDescriptors(view) {
  if (view === 'done') return [{ p: 'CompletedSort', d: 'desc' }];
  return [{ p: 'ScoreValue', d: 'desc' }];
}

export function viewTitle(view) {
  const titles = {
    dashboard: 'Dashboard', today: t("Today's to-dos"), all: t('All tasks'), mine: t('My tasks'), byref: t('By owner'),
    byproject: t('By project'), byclient: t('By client'), done: t('Completed'), settings: t('Settings'),
  };
  return titles[view];
}

/** Subtitle text under the page title (Refresh-Tasks). */
export function viewSubtitle(view, quick, n, settings) {
  switch (view) {
    case 'dashboard': return quick === 'urgent' ? t('{0} urgent tasks', n) : quick === 'overdue' ? t('{0} overdue tasks', n) : t('{0} open tasks · automatically sorted by urgency', n);
    case 'all': return t('{0} tasks listed', n);
    case 'mine': return settings.userName ? t('{0} tasks assigned to {1}', n, settings.userName) : '';
    case 'byref': return t('{0} open tasks grouped by owner', n);
    case 'byproject': return t('{0} open tasks grouped by project', n);
    case 'byclient': return t('{0} open tasks grouped by client', n);
    case 'done': return t('{0} completed tasks', n);
    default: return '';
  }
}

/** Info bar and empty-state content for the task table. */
export function tableMessages(state, { view, quick, query, filters, count }) {
  const s = state.settings;
  const out = { info: null, empty: null };
  if (view === 'mine' && !s.userName) out.info = t('To use «My tasks», set your name in Settings → Appearance and preferences (it must match the task owner).');
  if (count === 0) {
    const filtered = String(query).trim() !== '' || !!(filters.status || filters.priority || filters.client || filters.project || filters.referent || quick);
    if (state.tasks.length === 0) {
      out.empty = { title: t('No tasks yet'), text: t('Create your first task: NEXORA will sort them for you based on priority, due date, reminders and age.'), showNew: true };
    } else if (filtered) {
      out.empty = { title: t('No results'), text: t('No task matches the active filters. Try clearing them.'), showNew: false };
    } else if (view === 'done') {
      out.empty = { title: t('No completed tasks'), text: t('Tasks moved to a «closed» status will appear here.'), showNew: false };
    } else if (view === 'mine') {
      out.empty = { title: t('No tasks assigned to you'), text: '', showNew: false };
    } else {
      out.empty = { title: t('All done!'), text: t('There are no open tasks.'), showNew: false };
    }
  }
  return out;
}

/** Update-ActionButtons: enabled state of the action buttons. selected = the selected row (or null), checked = bulk-checked rows. */
export function actionState(selected, checkedRows) {
  const has = !!selected;
  const multiple = checkedRows.length >= 2;
  const out = {
    edit: has,
    reminder: has || multiple,
    duplicate: has || multiple,
    delete: has || multiple,
    complete: false,
    duplicateTip: multiple ? t('Duplicate checked tasks') : t('Duplicate the selected task'),
    deleteTip: multiple ? t('Delete checked tasks (Del)') : t('Delete the selected task (Del)'),
  };
  if (multiple) {
    const openChecked = checkedRows.filter((r) => !r.IsClosed).length;
    out.reminder = openChecked > 0; out.complete = openChecked > 0;
    out.reminderTip = t('Log a reminder on the checked tasks');
    out.completeTip = t('Mark the checked tasks as completed');
  } else {
    out.reminder = has && !selected.IsClosed; out.complete = has && !selected.IsClosed;
    out.reminderTip = t('Log a reminder on the selected task');
    out.completeTip = t('Mark the selected task as completed');
  }
  return out;
}

/** Text of a bulk-action toast: `skipped` = checked tasks that were already closed. */
export function bulkResultText(format, count, skipped) {
  let text = t(format, count);
  if (skipped > 0) text += ' ' + t('({0} already closed, skipped)', skipped);
  return text;
}

/** Weights moved by a slider: the others are redistributed proportionally so the sum stays 100 (Update-WeightsFromSlider). */
export function redistributeWeights(values, movedIndex, newValue) {
  const v = Math.round(newValue);
  const rem = 100 - v;
  const oth = [0, 1, 2, 3].filter((i) => i !== movedIndex);
  const osum = oth.reduce((a, i) => a + Math.trunc(values[i]), 0);
  const nw = {};
  if (osum <= 0) {
    const each = Math.floor(rem / 3); const left = rem - 3 * each;
    for (const i of oth) nw[i] = each;
    nw[oth[0]] += left;
  } else {
    let tot = 0;
    for (const i of oth) {
      // [int][math]::Round: banker's rounding
      const x = (values[i] * rem) / osum;
      const fl = Math.floor(x); const diff = x - fl;
      const r = diff < 0.5 ? fl : diff > 0.5 ? fl + 1 : (fl % 2 === 0 ? fl : fl + 1);
      nw[i] = r; tot += r;
    }
    const diff = rem - tot;
    const big = psSort(oth, (a, b) => compareValues(nw[b], nw[a]))[0];
    nw[big] = Math.max(0, nw[big] + diff);
  }
  const out = [...values];
  for (const i of oth) out[i] = nw[i];
  out[movedIndex] = v;
  return out;
}

export { getProp, toArray };
