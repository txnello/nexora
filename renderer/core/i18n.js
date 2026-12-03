// i18n.js - translation and culture helpers (port of Utils.ps1: Set-Language / T, UiCulture).
// The source text of the application is English and is the translation KEY (like in the PowerShell version);
// the Italian table lives in renderer/locales/it.json and en.json maps every key to itself.
// No DOM / Electron / Node dependencies.

let lang = 'en';
const tables = { en: null, it: null };

export const MONTHS = {
  en: {
    full: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    abbr: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  },
  it: {
    full: ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'],
    abbr: ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'],
  },
};

/** Registers a translation table ({ key: text }) for a language. */
export function registerTable(code, table) {
  tables[code] = table;
}

/** Sets the UI language: 'en' (default) or 'it' (anything else = 'en'). */
export function setLanguage(code) {
  lang = code === 'it' ? 'it' : 'en';
}

export function getLanguage() {
  return lang;
}

/** BCP-47 locale used for culture-sensitive comparisons (en-US / it-IT like the PowerShell UiCulture). */
export function getLocale() {
  return lang === 'it' ? 'it-IT' : 'en-US';
}

/** .NET-style composite formatting: {0}, {1}, ... ({{ and }} are escaped braces). */
export function formatText(text, args) {
  return String(text).replace(/\{\{|\}\}|\{(\d+)\}/g, (m, idx) => {
    if (m === '{{') return '{';
    if (m === '}}') return '}';
    const i = Number(idx);
    if (i >= args.length) throw new Error('Format error: missing argument {' + i + '}');
    const v = args[i];
    return v === null || v === undefined ? '' : formatArg(v);
  });
}

function formatArg(v) {
  if (typeof v === 'number') return formatNumber(v);
  return String(v);
}

/** Decimal number as text in the current culture (it: decimal comma). */
export function formatNumber(n) {
  const s = String(n);
  return lang === 'it' ? s.replace('.', ',') : s;
}

/** Fixed decimals in the current culture ('0.0' -> 1 decimal, '0' -> integer), like .NET ToString('0.0', culture). */
export function formatFixed(n, decimals) {
  // .NET rounds half away from zero when formatting; JS toFixed rounds the binary value: add a tiny epsilon-free fix
  const f = Math.pow(10, decimals);
  const r = Math.sign(n) * Math.round(Math.abs(n) * f + 1e-9) / f;
  const s = r.toFixed(decimals);
  return lang === 'it' ? s.replace('.', ',') : s;
}

/**
 * Translates text (the key is the English text). Optional args fill the placeholders {0}, {1}...
 * Like Utils.ps1 T: the format operator is applied only when arguments are passed.
 */
export function t(key, ...args) {
  let s = key;
  const table = tables[lang];
  if (lang === 'it' && table && Object.prototype.hasOwnProperty.call(table, key)) s = table[key];
  if (args.length > 0) s = formatText(s, args);
  return s;
}

/** True when the key has a translation in the table of the given language. */
export function hasKey(code, key) {
  const table = tables[code];
  return !!table && Object.prototype.hasOwnProperty.call(table, key);
}

export function tableKeys(code) {
  return tables[code] ? Object.keys(tables[code]) : [];
}

// ------------------------------------------------------------------ String comparison (Windows NLS word sort emulation)
// Windows PowerShell 5.1 sorts with .NET Framework CompareInfo (NLS): culture-aware, case-insensitive for Sort-Object. Intl.Collator (ICU) agrees for
// letters, digits, accents and case, but differs in a few places that DO occur in names, so they are aligned here:
//  - hyphen and apostrophe are ignored ("O'Neil" sorts as "ONeil", "Anna-Maria" as "AnnaMaria"); only if the rest is equal does the one without come first
//  - ligatures compare equal to their expansion (ss = ß, ae = æ, oe = œ), the dotless ı is a variant of i
//  - punctuation / symbols come in the NLS order: space ! " # $ % & ( ) * , . / : ; ? @ [ \ ] ^ _ ` { | } ~ + < = >
// Anything else (exotic scripts, rare letters such as ø or þ) is left to ICU. The differential tests cover these rules.
const NLS_PUNCT = ' !"#$%&()*,./:;?@[\]^_`{|}~+<=>';
let punctMap = null;
function getPunctMap() {
  if (!punctMap) {
    const icu = [...NLS_PUNCT].sort(new Intl.Collator('en').compare);
    punctMap = new Map([...NLS_PUNCT].map((ch, i) => [ch, icu[i]]));
  }
  return punctMap;
}
const LIGATURES = { 'ß': 'ss', 'ẞ': 'SS', 'æ': 'ae', 'Æ': 'AE', 'œ': 'oe', 'Œ': 'OE', 'ı': 'ị' };

function prepare(text) {
  const map = getPunctMap();
  let base = '';
  const ignored = [];
  for (const ch of String(text).normalize('NFC')) {
    if (ch === "'" || ch === '-') { ignored.push([base.length, ch]); continue; }
    base += LIGATURES[ch] ?? map.get(ch) ?? ch;
  }
  return { base, ignored };
}

function makeComparer(sensitivity) {
  const col = new Intl.Collator(getLocale(), { sensitivity });
  return {
    compare(a, b) {
      const x = prepare(a); const y = prepare(b);
      const r = col.compare(x.base, y.base);
      if (r !== 0) return r;
      const n = Math.min(x.ignored.length, y.ignored.length);
      for (let i = 0; i < n; i++) {
        if (x.ignored[i][0] !== y.ignored[i][0]) return x.ignored[i][0] < y.ignored[i][0] ? 1 : -1; // the ignored mark that comes later sorts first
        if (x.ignored[i][1] !== y.ignored[i][1]) return x.ignored[i][1] === "'" ? -1 : 1;
      }
      return x.ignored.length === y.ignored.length ? 0 : x.ignored.length < y.ignored.length ? -1 : 1;
    },
  };
}

/** Culture-sensitive, case-insensitive comparer for names (Sort-Object): a < B, accents still matter. */
export function nameCollator() {
  return makeComparer('accent');
}

/** Culture-sensitive comparer for the table sort (lower case first like .NET culture compare). */
export function sortCollator() {
  return makeComparer('variant');
}
