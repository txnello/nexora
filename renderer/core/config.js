// config.js - settings: defaults, repair, date format helpers (port of the pure parts of Config.ps1).
// The state-changing operations (add/update/remove statuses, owners...) are in app.js.
import { t, MONTHS, getLanguage } from './i18n.js';
import {
  newId, toArray, getProp, str, psBool, tryParseDouble, testHexColor, eqi, lc, roundEven,
  parseDateValue, formatDatePattern, dateOnly, dayDiff, makeLocalDate, isPlainObject, psSort, compareValues,
} from './utils.js';
import { repairRetentionDays, DEFAULT_RETENTION_DAYS } from './folders.js';

export const DEFAULT_NAMES = {
  en: { todo: 'To do', doing: 'In progress', waiting: 'Waiting', blocked: 'Blocked', done: 'Done', low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' },
  it: { todo: 'Da fare', doing: 'In lavorazione', waiting: 'In attesa', blocked: 'Bloccato', done: 'Completato', low: 'Bassa', medium: 'Media', high: 'Alta', urgent: 'Urgente' },
};

const inCI = (value, list) => list.some((x) => eqi(x, value));

/** Translates the default status/priority names (only if not customized by the user). */
export function convertDefaultNames(settings, language) {
  const key = lc(language);
  const target = DEFAULT_NAMES[key];
  if (!target) return;
  for (const item of [...settings.statuses, ...settings.priorities]) {
    const tid = Object.keys(target).find((k) => eqi(k, item.id));
    if (tid === undefined) continue;
    for (const l of Object.keys(DEFAULT_NAMES)) {
      if (l !== key && eqi(item.name, DEFAULT_NAMES[l][tid])) item.name = target[tid];
    }
  }
}

export const DATE_FORMATS = ['dd/MM/yyyy', 'yyyy-MM-dd', 'MM/dd/yyyy', 'dd MMM yyyy', 'd MMMM yyyy'];
export const getDateFormats = () => [...DATE_FORMATS];

export function getColorPalette() {
  return ['#6B7280', '#3B82F6', '#06B6D4', '#10B981', '#84CC16', '#EAB308', '#F59E0B', '#F97316', '#EF4444', '#EC4899', '#8B5CF6', '#6366F1'];
}

export function getDefaultSettings() {
  return {
    version: 1,
    referents: [],
    projects: [],
    clients: [],
    statuses: [
      { id: 'todo', name: 'To do', color: '#6B7280', isClosed: false, scoreValue: 10 },
      { id: 'doing', name: 'In progress', color: '#3B82F6', isClosed: false, scoreValue: 10 },
      { id: 'waiting', name: 'Waiting', color: '#F59E0B', isClosed: false, scoreValue: 7 }, // new installs only: existing files without a weight stay at 10
      { id: 'blocked', name: 'Blocked', color: '#EF4444', isClosed: false, scoreValue: 5 },
      { id: 'done', name: 'Done', color: '#10B981', isClosed: true, scoreValue: 10 },
    ],
    priorities: [
      { id: 'low', name: 'Low', value: 1, color: '#6B7280' },
      { id: 'medium', name: 'Medium', value: 2, color: '#3B82F6' },
      { id: 'high', name: 'High', value: 3, color: '#F97316' },
      { id: 'urgent', name: 'Urgent', value: 4, color: '#EF4444' },
    ],
    scoring: {
      weights: { priority: 35, deadline: 35, reminders: 20, age: 10 },
      noDueScore: 40,
      ageCapDays: 90,
      urgentThreshold: 70,
      deadlineDecayDays: 9,
      reminderCurve: 3,
    },
    language: 'en',
    lastRunVersion: '',
    theme: 'dark',
    dateFormat: 'dd/MM/yyyy',
    projectFolderRetentionDays: DEFAULT_RETENTION_DAYS, // days after a task is completed before its project folder is deleted; null = keep forever
    weekStart: 0, // first day of the week in the task calendar: 0 = Sunday ... 6 = Saturday (new in 2.0.2; versions before ignore it)
    codePrefix: 'TSK',
    nextCodeNumber: 1001,
    userName: '',
    maxBackups: 30,
    openOnStartup: true,
    hideOnClose: true,
    preferencesVersion: 2,
  };
}

/** Number from any value, clamped to [min, max]; the default when it is not a number. */
export function getBoundedNumber(value, def, min, max) {
  if (value !== null && value !== undefined) {
    const n = tryParseDouble(value);
    if (n !== null) return Math.max(min, Math.min(max, n));
  }
  return def;
}

/** [int] cast of a double (round half to even). */
export function toInt(n) {
  return Math.trunc(roundEven(n));
}

/** Rounds 4 weights to integers summing exactly to 100 (largest remainder method). */
export function getNormalizedWeights(weights) {
  const w = weights.map((x) => Math.max(0.0, x));
  const sum = w.reduce((a, b) => a + b, 0);
  if (sum <= 0) return [35, 35, 20, 10];
  const scaled = w.map((x) => (x * 100.0) / sum);
  const floor = scaled.map((x) => Math.floor(x));
  const rest = 100 - floor.reduce((a, b) => a + b, 0);
  const order = psSort([0, 1, 2, 3], (a, b) => compareValues(-(scaled[a] - floor[a]), -(scaled[b] - floor[b]))); // Sort-Object: not stable, ties come out as in PowerShell
  for (let i = 0; i < rest; i++) floor[order[i]]++;
  return floor;
}

function repairNamedList(raw, key, idPrefix) {
  const list = [];
  const seen = new Set();
  for (const r of toArray(getProp(raw, key, []))) {
    const name = str(getProp(r, 'name', '')).trim();
    if (name === '' || seen.has(lc(name))) continue;
    seen.add(lc(name));
    let id = str(getProp(r, 'id', ''));
    if (id === '') id = idPrefix + newId().substring(0, 8);
    list.push({ id, name });
  }
  return list;
}

/** Merges the data read from disk with the defaults, discarding invalid values. */
export function repairSettings(raw) {
  const d = getDefaultSettings();
  if (raw === null || raw === undefined) return d;

  d.referents = repairNamedList(raw, 'referents', 'rf');
  d.projects = repairNamedList(raw, 'projects', 'pj');
  d.clients = repairNamedList(raw, 'clients', 'cl');

  // statuses
  let st = [];
  let seen = new Set();
  for (const s of toArray(getProp(raw, 'statuses', []))) {
    const id = str(getProp(s, 'id', ''));
    const name = str(getProp(s, 'name', '')).trim();
    if (id === '' || name === '' || seen.has(lc(id))) continue;
    seen.add(lc(id));
    let col = str(getProp(s, 'color', '#6B7280'));
    if (!testHexColor(col)) col = '#6B7280';
    const sv = toInt(getBoundedNumber(getProp(s, 'scoreValue', 10), 10, 1, 10)); // absent/invalid = 10 (no reduction)
    st.push({ id, name, color: col.toUpperCase(), isClosed: psBool(getProp(s, 'isClosed', false)), scoreValue: sv });
  }
  if (st.length === 0) st = d.statuses;
  if (!st.some((x) => !x.isClosed)) st[0].isClosed = false;
  d.statuses = st;

  // priorities
  let pr = [];
  seen = new Set();
  for (const p of toArray(getProp(raw, 'priorities', []))) {
    const id = str(getProp(p, 'id', ''));
    const name = str(getProp(p, 'name', '')).trim();
    if (id === '' || name === '' || seen.has(lc(id))) continue;
    seen.add(lc(id));
    let col = str(getProp(p, 'color', '#6B7280'));
    if (!testHexColor(col)) col = '#6B7280';
    pr.push({ id, name, value: getBoundedNumber(getProp(p, 'value', 1), 1, -1000, 1000), color: col.toUpperCase() });
  }
  if (pr.length === 0) pr = d.priorities;
  d.priorities = pr;

  // scoring
  const rs = getProp(raw, 'scoring', null);
  if (rs !== null) {
    const rw = getProp(rs, 'weights', null);
    if (rw !== null) {
      const arr = [
        getBoundedNumber(getProp(rw, 'priority', 35), 35, 0, 100),
        getBoundedNumber(getProp(rw, 'deadline', 35), 35, 0, 100),
        getBoundedNumber(getProp(rw, 'reminders', 20), 20, 0, 100),
        getBoundedNumber(getProp(rw, 'age', 10), 10, 0, 100),
      ];
      const n = getNormalizedWeights(arr);
      d.scoring.weights = { priority: n[0], deadline: n[1], reminders: n[2], age: n[3] };
    }
    d.scoring.noDueScore = getBoundedNumber(getProp(rs, 'noDueScore', 40), 40, 0, 100);
    d.scoring.ageCapDays = getBoundedNumber(getProp(rs, 'ageCapDays', 90), 90, 1, 3650);
    d.scoring.urgentThreshold = getBoundedNumber(getProp(rs, 'urgentThreshold', 70), 70, 1, 100);
    d.scoring.deadlineDecayDays = getBoundedNumber(getProp(rs, 'deadlineDecayDays', 9), 9, 1, 365);
    d.scoring.reminderCurve = getBoundedNumber(getProp(rs, 'reminderCurve', 3), 3, 0.5, 50);
  }

  d.lastRunVersion = str(getProp(raw, 'lastRunVersion', ''));
  const lang = str(getProp(raw, 'language', 'en'));
  if (inCI(lang, ['en', 'it'])) d.language = lang;
  convertDefaultNames(d, d.language);
  const theme = str(getProp(raw, 'theme', 'dark'));
  if (inCI(theme, ['dark', 'light'])) d.theme = theme;
  const fmt = str(getProp(raw, 'dateFormat', 'dd/MM/yyyy'));
  if (inCI(fmt, DATE_FORMATS)) d.dateFormat = fmt;
  d.projectFolderRetentionDays = repairRetentionDays(raw && typeof raw === 'object' ? raw.projectFolderRetentionDays : undefined, !!raw && typeof raw === 'object' && Object.prototype.hasOwnProperty.call(raw, 'projectFolderRetentionDays'));
  const ws = getProp(raw, 'weekStart', 0);
  d.weekStart = typeof ws === 'number' && Number.isInteger(ws) && ws >= 0 && ws <= 6 ? ws : 0; // anything else: Sunday
  const pre = str(getProp(raw, 'codePrefix', 'TSK')).trim().toUpperCase();
  if (/^[A-Z0-9]{1,10}$/.test(pre)) d.codePrefix = pre;
  d.nextCodeNumber = toInt(getBoundedNumber(getProp(raw, 'nextCodeNumber', 1001), 1001, 1, 99999999));
  d.userName = str(getProp(raw, 'userName', '')).trim();
  d.maxBackups = toInt(getBoundedNumber(getProp(raw, 'maxBackups', 30), 30, 5, 500));
  d.openOnStartup = psBool(getProp(raw, 'openOnStartup', true));
  const preferencesVersion = getBoundedNumber(getProp(raw, 'preferencesVersion', 1), 1, 1, 2);
  d.hideOnClose = preferencesVersion < 2 ? true : psBool(getProp(raw, 'hideOnClose', true));
  d.preferencesVersion = 2;
  return d;
}

// ------------------------------------------------------------------ Date

/** Format-AppDate: date as text in the user's date format; '' when there is no valid date. */
export function formatAppDate(value, settings) {
  const d = parseDateValue(value);
  if (!d) return '';
  const fmt = settings ? settings.dateFormat : 'dd/MM/yyyy';
  return formatDatePattern(d, fmt, getLanguage());
}

const PARSE_FORMATS = ['dd/MM/yyyy', 'd/M/yyyy', 'yyyy-MM-dd', 'dd-MM-yyyy', 'dd.MM.yyyy', 'd MMMM yyyy', 'dd MMM yyyy'];

/** DateTime.TryParseExact with a single custom pattern (tokens d dd M MM MMM MMMM yyyy; other characters are literal). */
function tryParseExact(text, pattern, lang) {
  const months = MONTHS[lang === 'it' ? 'it' : 'en'];
  const tokens = pattern.match(/yyyy|MMMM|MMM|MM|M|dd|d|./g) || [];
  let pos = 0;
  let y = null, mo = null, d = null;
  for (const tok of tokens) {
    if (tok === 'yyyy') {
      const m = /^\d{4}/.exec(text.slice(pos));
      if (!m) return null;
      y = Number(m[0]); pos += 4;
    } else if (tok === 'MM' || tok === 'dd') {
      const m = /^\d{1,2}/.exec(text.slice(pos));
      if (!m || (tok === 'dd' && m[0].length < 1)) return null;
      // dd / MM need two digits (a single digit is only accepted by d / M)
      if (m[0].length !== 2) return null;
      if (tok === 'MM') mo = Number(m[0]); else d = Number(m[0]);
      pos += 2;
    } else if (tok === 'M' || tok === 'd') {
      const m = /^\d{1,2}/.exec(text.slice(pos));
      if (!m) return null;
      if (tok === 'M') mo = Number(m[0]); else d = Number(m[0]);
      pos += m[0].length;
    } else if (tok === 'MMM' || tok === 'MMMM') {
      const names = tok === 'MMM' ? months.abbr : months.full;
      const rest = text.slice(pos).toLowerCase();
      let found = -1, foundLen = 0;
      names.forEach((n, i) => {
        if (rest.startsWith(n.toLowerCase()) && n.length > foundLen) { found = i; foundLen = n.length; }
      });
      if (found < 0) return null;
      mo = found + 1; pos += foundLen;
    } else {
      if (text[pos] !== tok) return null;
      pos++;
    }
  }
  if (pos !== text.length) return null;
  if (y === null || mo === null || d === null) return null;
  return makeLocalDate(y, mo, d);
}

/** Parses the text entered by the user with the user's format first and then the fixed list; null if invalid. */
export function parseAppDate(text, settings) {
  if (text === null || text === undefined || String(text).trim() === '') return null;
  const formats = [];
  if (settings) formats.push(settings.dateFormat);
  formats.push(...PARSE_FORMATS);
  const s = String(text).trim();
  const lang = getLanguage();
  for (const f of formats) {
    const d = tryParseExact(s, f, lang);
    if (d) return dateOnly(d);
  }
  return null;
}

/** Relative text: today, tomorrow, in 5 days, overdue by 3 days ('' without a due date). */
export function formatDueHint(dueDate, today = new Date()) {
  const due = parseDateValue(dueDate);
  if (!due) return '';
  const n = dayDiff(due, today);
  if (n === 0) return t('today');
  if (n === 1) return t('tomorrow');
  if (n === -1) return t('overdue by 1 day');
  if (n < 0) return t('overdue by {0} days', -n);
  return t('in {0} days', n);
}

// ------------------------------------------------------------------ Validation helpers used by the state operations

/** Assert-ValidName for statuses and priority levels (max 40 characters, unique ignoring case). */
export function assertValidName(name, list, exceptId, kind) {
  const n = String(name).trim();
  if (n.length === 0) throw new Error(t('The name is required.'));
  if (n.length > 40) throw new Error(t('The name cannot exceed 40 characters.'));
  if (list.some((x) => !eqi(x.id, exceptId) && eqi(x.name, n))) {
    if (kind === 'status') throw new Error(t('A status named "{0}" already exists.', n));
    throw new Error(t('A priority level named "{0}" already exists.', n));
  }
}

/** Assert-ValidScoreValue: whole number from 1 to 10. */
export function assertValidScoreValue(value) {
  const v = tryParseDouble(value);
  if (v === null || v !== Math.floor(v) || v < 1 || v > 10) throw new Error(t('The score weight must be a whole number from 1 to 10.'));
  return v;
}

export { isPlainObject };
