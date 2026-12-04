// folders.js - project folders: names, validation and the retention rule. Pure functions (no DOM, no Electron, no file system),
// shared by the app, the main process (which validates every name again) and the tests.
//
// A project folder is an OPTIONAL folder on disk linked to one task (a task has 0 or 1 folder, a folder belongs to exactly one task).
// It lives in <data folder>\ProjectFolders\<name>. The task stores only the folder NAME (task.folder), never a path.
// Retention period: a folder is deleted `retentionDays` days after its task was completed (task.completedAt). null = keep forever.
import { parseDateValue } from './utils.js';

export const PROJECT_FOLDERS_DIR = 'ProjectFolders';
export const FOLDER_NAME_MAX = 100;
export const DEFAULT_RETENTION_DAYS = 30;
export const MIN_RETENTION_DAYS = 1;
export const MAX_RETENTION_DIGITS = 6; // the field accepts up to 999999 days; "no limit" is a separate choice

const FORBIDDEN = /[\u0000-\u001f<>:"/\\|?*]/;
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;

/** True when `name` is a single, safe path segment (no separators, no reserved Windows names, no trailing dot or space). */
export function isValidFolderName(name) {
  if (typeof name !== 'string') return false;
  if (name.length < 1 || name.length > FOLDER_NAME_MAX) return false;
  if (FORBIDDEN.test(name)) return false;
  if (name === '.' || name === '..') return false;
  if (/[. ]$/.test(name) || /^ /.test(name)) return false;
  if (RESERVED.test(name)) return false;
  return true;
}

/** Turns any text into a valid folder name (forbidden characters become spaces, runs of spaces collapse). */
export function sanitizeFolderName(text, max = 80) {
  let s = String(text ?? '').replace(/[\u0000-\u001f<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length > max) s = s.slice(0, max).trim();
  s = s.replace(/[. ]+$/, '');
  if (RESERVED.test(s)) s = '_' + s;
  return s;
}

/** Suggested folder name of a task: "CODE - title". */
export function buildFolderName(code, title) {
  const name = sanitizeFolderName(`${code ?? ''} - ${title ?? ''}`);
  const fallback = sanitizeFolderName(code) || 'Task';
  return isValidFolderName(name) && name !== '-' ? name : fallback;
}

/** The value of task.folder after repair: a valid name or ''. */
export function repairFolderField(value) {
  const s = typeof value === 'string' ? value : '';
  return isValidFolderName(s) ? s : '';
}

/**
 * Retention setting after repair: a whole number of days >= 1, or null for "no limit". A missing or invalid value gives the default.
 * (null is a deliberate choice: it is stored as null in settings.json.)
 */
export function repairRetentionDays(value, present = true) {
  if (!present) return DEFAULT_RETENTION_DAYS;
  if (value === null) return null;
  if (typeof value === 'number' && Number.isInteger(value) && value >= MIN_RETENTION_DAYS && value <= 10 ** MAX_RETENTION_DIGITS - 1) return value;
  return DEFAULT_RETENTION_DAYS;
}

/** Parses the text of the numeric field: a whole number 1..999999 or null when it is not valid. */
export function parseRetentionInput(text) {
  const s = String(text ?? '').trim();
  if (!/^\d{1,6}$/.test(s)) return null;
  const n = Number(s);
  return n >= MIN_RETENTION_DAYS ? n : null;
}

/** Tasks whose folder has outlived the retention period: completed at least `days` days ago. Nothing expires when days is null. */
export function expiredFolderTasks(tasks, days, now) {
  if (days === null || days === undefined) return [];
  const limit = days * 86400000;
  const out = [];
  for (const t of tasks) {
    if (!t.folder || !t.completedAt) continue;
    const done = parseDateValue(t.completedAt);
    if (!done) continue;
    if (now.getTime() - done.getTime() >= limit) out.push(t);
  }
  return out;
}
