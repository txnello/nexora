// priority.js - prioritization engine (port of Priority.ps1). Pure functions, no UI / storage dependencies.
//
// Score = P*wP + S*wS + L*wL + A*wA   (weights in percentage, sum = 100)
// Each factor is normalized to 0..100:
//   P  manual priority   : (value - min) / (max - min) * 100 on configured levels
//   S  deadline          : overdue = 100; today = 95; then exponential decay 95*exp(-days/decay); no deadline = noDueScore
//   L  reminders         : 100 * (1 - exp(-n / curve))  -> increasing but saturating (never above 100)
//   A  age               : min(days_open, ageCapDays) / ageCapDays * 100 -> max cap
// The result is multiplied by the weight of the task's status (1..10, 10 = no reduction): score = score * weight / 10.
import { parseDateValue, dateOnly, dayDiff, eqi, roundEven, tryParseDouble, psBool, tryParseInt } from './utils.js';

const minOf = (arr, key) => arr.reduce((m, x) => Math.min(m, Number(x[key])), Infinity);
const maxOf = (arr, key) => arr.reduce((m, x) => Math.max(m, Number(x[key])), -Infinity);

/** Weight of a status in the score (1..10, whole number). Missing or invalid values count as 10. */
export function getStatusScoreValue(statusId, statuses) {
  const st = (statuses || []).find((s) => eqi(s.id, statusId));
  if (!st || st.scoreValue === undefined || st.scoreValue === null) return 10;
  const v = tryParseDouble(st.scoreValue);
  if (v === null) return 10;
  return Math.max(1, Math.min(10, roundEven(v)));
}

export function getPriorityFactor(priorityId, priorities) {
  const lv = priorities || [];
  if (lv.length <= 1) return 50.0;
  const min = minOf(lv, 'value');
  const max = maxOf(lv, 'value');
  const p = lv.find((x) => eqi(x.id, priorityId));
  if (!p || max === min) return 50.0;
  return Math.max(0.0, Math.min(100.0, ((Number(p.value) - min) / (max - min)) * 100.0));
}

export function getDeadlineFactor(dueDate, today, scoring) {
  const due = parseDateValue(dueDate);
  if (!due) return Number(scoring.noDueScore);
  const days = dayDiff(due, today);
  if (days < 0) return 100.0;
  const decay = Math.max(1.0, Number(scoring.deadlineDecayDays));
  return Math.min(95.0, 95.0 * Math.exp(-days / decay));
}

export function getReminderFactor(count, scoring) {
  if (count <= 0) return 0.0;
  const curve = Math.max(0.5, Number(scoring.reminderCurve));
  return 100.0 * (1.0 - Math.exp(-count / curve));
}

export function getAgeFactor(createdAt, today, scoring) {
  const c = parseDateValue(createdAt);
  if (!c) return 0.0;
  const cap = Math.max(1.0, Number(scoring.ageCapDays));
  const days = Math.max(0.0, dayDiff(today, c));
  return Math.min(100.0, (days / cap) * 100.0);
}

/** [int] cast of a value stored in a task (reminders): same as PowerShell [int]$x (round-to-even for fractions). */
function intCast(v) {
  if (typeof v === 'number') return Math.trunc(roundEven(v));
  const n = tryParseInt(v);
  return n === null ? 0 : n;
}

export function getScoreBreakdown(task, settings, today = new Date()) {
  const sc = settings.scoring;
  const w = sc.weights;
  const p = getPriorityFactor(task.priorityId, settings.priorities);
  const s = getDeadlineFactor(task.dueDate, today, sc);
  const l = getReminderFactor(intCast(task.reminders), sc);
  const a = getAgeFactor(task.createdAt, today, sc);
  let total = (p * w.priority + s * w.deadline + l * w.reminders + a * w.age) / 100.0;
  const statusValue = getStatusScoreValue(task.statusId, settings.statuses);
  total = total * statusValue / 10.0;
  total = Math.max(0.0, Math.min(100.0, total));
  return {
    StatusValue: statusValue,
    Priority: roundEven(p, 1),
    Deadline: roundEven(s, 1),
    Reminders: roundEven(l, 1),
    Age: roundEven(a, 1),
    Total: roundEven(total, 1),
  };
}

export function getTaskScore(task, settings, today = new Date()) {
  return getScoreBreakdown(task, settings, today).Total;
}

export function testStatusClosed(statusId, statuses) {
  const st = (statuses || []).find((s) => eqi(s.id, statusId));
  if (!st) return false;
  return psBool(st.isClosed);
}

/** Urgent = open task with highest manual priority OR score above threshold. */
export function testTaskUrgent(task, settings) {
  if (testStatusClosed(task.statusId, settings.statuses)) return false;
  const lv = settings.priorities || [];
  if (lv.length > 1) {
    const max = maxOf(lv, 'value');
    const p = lv.find((x) => eqi(x.id, task.priorityId));
    if (p && Number(p.value) >= max) return true;
  }
  return task.score !== null && task.score !== undefined && Number(task.score) >= Number(settings.scoring.urgentThreshold);
}

export function testTaskOverdue(task, settings, today = new Date()) {
  if (testStatusClosed(task.statusId, settings.statuses)) return false;
  const due = parseDateValue(task.dueDate);
  if (!due) return false;
  return dateOnly(due).getTime() < dateOnly(today).getTime();
}

/** Recomputes the score of all tasks; completed tasks are excluded from the ranking (score = null). */
export function updateAllScores(state, today = new Date()) {
  for (const t of state.tasks) {
    if (testStatusClosed(t.statusId, state.settings.statuses)) t.score = null;
    else t.score = getTaskScore(t, state.settings, today);
  }
  state.lastScoreDay = dateOnly(today);
}
