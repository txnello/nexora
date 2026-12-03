// utils.js - shared utility functions (port of Utils.ps1). No DOM / Electron / Node dependencies.
import { MONTHS, getLanguage, nameCollator } from './i18n.js';

// eslint-disable-next-line no-control-regex
const ASCII = /^[\u0000-\u007F]*$/;

/** New unique id: 32 hex characters like [guid]::NewGuid().ToString('N'). */
export function newId() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID().replace(/-/g, '');
  const b = new Uint8Array(16);
  if (c && c.getRandomValues) c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** Any value (null, scalar, object, array) -> array without nulls (ConvertTo-List / @(...)). */
export function toArray(v) {
  if (v === null || v === undefined) return [];
  return Array.isArray(v) ? v : [v];
}

export function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date);
}

/** Property lookup like Get-Prop: missing OR null -> default. PowerShell property names are case-insensitive. */
export function getProp(obj, name, def = null) {
  if (obj === null || obj === undefined || typeof obj !== 'object') return def;
  let v = obj[name];
  if (v === undefined && !Object.prototype.hasOwnProperty.call(obj, name)) {
    const lower = name.toLowerCase();
    for (const k of Object.keys(obj)) {
      if (k.toLowerCase() === lower) { v = obj[k]; break; }
    }
  }
  return v === null || v === undefined ? def : v;
}

export function hasProp(obj, name) {
  if (obj === null || obj === undefined || typeof obj !== 'object') return false;
  if (Object.prototype.hasOwnProperty.call(obj, name)) return true;
  const lower = name.toLowerCase();
  return Object.keys(obj).some((k) => k.toLowerCase() === lower);
}

/** [string] cast (PowerShell: null -> '', numbers and booleans as invariant text, booleans 'True'/'False'). */
export function str(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'True' : 'False';
  if (v instanceof Date) return isoDateTime(v);
  if (typeof v === 'object') return Array.isArray(v) ? v.map(str).join(' ') : '[object]';
  return String(v);
}

/** [bool] cast of PowerShell: non-empty strings and non-zero numbers are true. */
export function psBool(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return v.length > 0;
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

/** [bool]::TryParse semantics ('true'/'false', case-insensitive, surrounding whitespace allowed). */
export function parseBoolText(v) {
  if (typeof v === 'boolean') return v;
  const s = str(v).trim().toLowerCase();
  return s === 'true';
}

/** [int]::TryParse: whole number in the int32 range (optional sign and surrounding spaces) or null. */
export function tryParseInt(v) {
  const s = str(v);
  if (!/^\s*[+-]?\d+\s*$/.test(s)) return null;
  const n = Number(s.trim());
  if (!Number.isFinite(n) || n > 2147483647 || n < -2147483648) return null;
  return n;
}

/** [double]::TryParse(Float, Invariant): decimal text with optional exponent, or null. */
export function tryParseDouble(v) {
  const s = str(v);
  const m = /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/.exec(s);
  if (!m) return null;
  const n = Number(s.trim());
  return Number.isFinite(n) ? n : null;
}

export function testHexColor(v) {
  return /^#[0-9A-Fa-f]{6}$/.test(str(v));
}

// ------------------------------------------------------------------ Dates (local time, no time zone in the files)

const pad2 = (n) => String(n).padStart(2, '0');

/** Builds a local Date from components; null when the components are not a real date/time. */
export function makeLocalDate(y, mo, d, h = 0, mi = 0, s = 0, ms = 0) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h < 0 || h > 23 || mi < 0 || mi > 59 || s < 0 || s > 59) return null;
  const dt = new Date(y, mo - 1, d, h, mi, s, ms);
  if (y >= 0 && y < 100) dt.setFullYear(y);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return dt;
}

/**
 * ConvertTo-DateTimeValue: Date or text -> Date (local) or null.
 * Accepts ISO 8601 (date, date-time, optional fraction and Z / offset), the legacy "/Date(ms)/" text written by
 * Windows PowerShell 5.1 and the invariant-culture formats M/d/yyyy and "d MMM yyyy".
 */
export function parseDateValue(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const s = str(value).trim();
  if (s === '') return null;
  let m = /^\\?\/Date\((-?\d+)([+-]\d{4})?\)\\?\/$/.exec(s);
  // Windows PowerShell 5.1 ConvertFrom-Json gives a DateTime (Kind Utc) whose clock fields are shown as they are, WITHOUT conversion
  // to local time: the same is done here so that both versions read the same file the same way (see docs/DECISIONS.md).
  if (m) { const u = new Date(Number(m[1])); return makeLocalDate(u.getUTCFullYear(), u.getUTCMonth() + 1, u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes(), u.getUTCSeconds(), u.getUTCMilliseconds()); }
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,7}))?)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i.exec(s);
  if (m) {
    const [, y, mo, d, h, mi, sec, frac, tz] = m;
    const ms = frac ? Math.floor(Number(('0.' + frac)) * 1000 + 1e-7) : 0;
    const local = makeLocalDate(+y, +mo, +d, h ? +h : 0, mi ? +mi : 0, sec ? +sec : 0, ms);
    if (!local) return null;
    if (!tz) return local;
    let offMin = 0;
    if (tz.toUpperCase() !== 'Z') {
      const sign = tz[0] === '-' ? -1 : 1;
      const digits = tz.slice(1).replace(':', '');
      offMin = sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2) || 0));
    }
    return new Date(Date.UTC(+y, +mo - 1, +d, h ? +h : 0, mi ? +mi : 0, sec ? +sec : 0, ms) - offMin * 60000);
  }
  // invariant culture: M/d/yyyy [H:mm[:ss]]
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (m) return makeLocalDate(+m[3], +m[1], +m[2], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0, m[6] ? +m[6] : 0);
  // invariant culture: d MMM yyyy / d MMMM yyyy / MMMM d, yyyy
  const en = MONTHS.en;
  const monthIndex = (name) => {
    const n = name.toLowerCase();
    let i = en.full.findIndex((x) => x.toLowerCase() === n);
    if (i < 0) i = en.abbr.findIndex((x) => x.toLowerCase() === n);
    return i;
  };
  m = /^(\d{1,2})\s+([A-Za-z]+)\.?,?\s+(\d{4})$/.exec(s);
  if (m) { const i = monthIndex(m[2]); if (i >= 0) return makeLocalDate(+m[3], i + 1, +m[1]); }
  m = /^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(s);
  if (m) { const i = monthIndex(m[1]); if (i >= 0) return makeLocalDate(+m[3], i + 1, +m[2]); }
  return null;
}

/** yyyy-MM-ddTHH:mm:ss (local) or null. */
export function formatIsoDateTime(value) {
  const d = parseDateValue(value);
  if (!d) return null;
  return isoDateTime(d);
}

export function isoDateTime(d) {
  return `${yearText(d)}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

/** yyyy-MM-dd (local) or null. */
export function formatIsoDate(value) {
  const d = parseDateValue(value);
  if (!d) return null;
  return `${yearText(d)}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function yearText(d) {
  return String(d.getFullYear()).padStart(4, '0');
}

/** Midnight (local) of a date: DateTime.Date. */
export function dateOnly(d) {
  const r = new Date(2000, 0, 1);
  r.setFullYear(d.getFullYear(), d.getMonth(), d.getDate()); // setFullYear: years 0-99 must not become 19xx
  return r;
}

/** Whole calendar days a - b ((a.Date - b.Date).Days): independent of daylight saving changes. */
export function dayDiff(a, b) {
  const utcDay = (x) => { const u = new Date(0); u.setUTCFullYear(x.getFullYear(), x.getMonth(), x.getDate()); return u.getTime(); };
  return Math.round((utcDay(a) - utcDay(b)) / 86400000);
}

export function addDays(d, n) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
}

/**
 * Formats a date with a .NET custom pattern (only the tokens NEXORA uses: d dd M MM MMM MMMM yyyy HH mm ss) in the
 * current language (month names). Everything else is copied as it is.
 */
export function formatDatePattern(d, pattern, lang = getLanguage()) {
  const months = MONTHS[lang === 'it' ? 'it' : 'en'];
  return pattern.replace(/yyyy|MMMM|MMM|MM|M|dd|d|HH|mm|ss/g, (tok) => {
    switch (tok) {
      case 'yyyy': return yearText(d);
      case 'MMMM': return months.full[d.getMonth()];
      case 'MMM': return months.abbr[d.getMonth()];
      case 'MM': return pad2(d.getMonth() + 1);
      case 'M': return String(d.getMonth() + 1);
      case 'dd': return pad2(d.getDate());
      case 'd': return String(d.getDate());
      case 'HH': return pad2(d.getHours());
      case 'mm': return pad2(d.getMinutes());
      case 'ss': return pad2(d.getSeconds());
      default: return tok;
    }
  });
}

// ------------------------------------------------------------------ PowerShell comparison helpers

/** -ieq / -eq on strings: case-insensitive (PowerShell default). Non-strings are compared with ===. */
export function eqi(a, b) {
  if (typeof a === 'string' && typeof b === 'string') {
    if (a === b) return true;
    // PowerShell compares strings with the culture rules of Windows: ASCII is the fast path, the rest (NFC / NFD forms, ss = ß ...) goes through the name comparer
    // eslint-disable-next-line no-control-regex
    if (ASCII.test(a) && ASCII.test(b)) return a.length === b.length && a.toLowerCase() === b.toLowerCase();
    return nameCollator().compare(a, b) === 0;
  }
  if (a === null || a === undefined) return b === null || b === undefined || b === '';
  return a === b;
}

/** Case-insensitive key (PowerShell @{} hashtables ignore case). */
export function lc(s) {
  return String(s).toLowerCase();
}

/** [math]::Round(x, digits): banker's rounding (midpoint to the nearest even), like .NET. */
export function roundEven(x, digits = 0) {
  const p = Math.pow(10, digits);
  const scaled = x * p;
  const fl = Math.floor(scaled);
  const diff = scaled - fl;
  let r;
  if (diff < 0.5) r = fl;
  else if (diff > 0.5) r = fl + 1;
  else r = fl % 2 === 0 ? fl : fl + 1;
  return r / p;
}

// ------------------------------------------------------------------ Sort-Object compatibility
/**
 * Port of the sort used by Windows PowerShell 5.1 `Sort-Object` (the classic .NET Framework Array.Sort quicksort, no insertion sort).
 * It is NOT stable: items whose keys compare equal come out in a fixed, scrambled order. The same order is reproduced here so that
 * ties (equal weights remainders, equal priority values, 'Anna' / 'anna' in a unique list ...) resolve exactly as in the original.
 * Returns a new array; `compare(a, b)` returns <0, 0, >0.
 */
export function psSort(items, compare) {
  const keys = Array.from(items);
  const quick = (left, right) => {
    do {
      let i = left; let j = right;
      // median of three: low, middle and high are pre-sorted in place and the middle one is the pivot
      const middle = i + ((j - i) >> 1);
      const swapIfGreater = (a, b) => { if (a !== b && compare(keys[a], keys[b]) > 0) { const t = keys[a]; keys[a] = keys[b]; keys[b] = t; } };
      swapIfGreater(i, middle); swapIfGreater(i, j); swapIfGreater(middle, j);
      const x = keys[middle];
      do {
        while (compare(keys[i], x) < 0) i++;
        while (compare(x, keys[j]) < 0) j--;
        if (i > j) break;
        if (i < j) { const t = keys[i]; keys[i] = keys[j]; keys[j] = t; }
        i++; j--;
      } while (i <= j);
      if (j - left <= right - i) { if (left < j) quick(left, j); left = i; } else { if (i < right) quick(i, right); right = j; }
    } while (left < right);
  };
  if (keys.length > 1) quick(0, keys.length - 1);
  return keys;
}

/** `Sort-Object -Unique`: sorted, then of every run of items that compare equal only the first one is kept. */
export function psSortUnique(items, compare) {
  const sorted = psSort(items, compare);
  const out = [];
  for (const x of sorted) if (out.length === 0 || compare(out[out.length - 1], x) !== 0) out.push(x);
  return out;
}

/** Numeric / ordinal comparer for `Sort-Object <property>` on numbers or ISO date strings. */
export const compareValues = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
