// Generates tests/fixtures/diff-inputs.json: deterministic (seeded) input cases for the differential tests.
// The same file is fed to the PowerShell modules (tests/tools/run-ps-oracle.ps1 -> diff-expected.json) and to the JS modules.
// Run:  node tests/tools/make-diff-inputs.mjs
import fs from 'node:fs';

let seed = 20260315;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[int(0, arr.length - 1)];
const chance = (p) => rnd() < p;
const pad = (n, l = 2) => String(n).padStart(l, '0');

const TODAY = '2026-03-15T09:30:00';
const base = new Date(2026, 2, 15);
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const isoT = (d, h = int(0, 23), m = int(0, 59), s = int(0, 59)) => `${iso(d)}T${pad(h)}:${pad(m)}:${pad(s)}`;
const off = (n) => new Date(base.getFullYear(), base.getMonth(), base.getDate() + n);

const STATUS = ['todo', 'doing', 'waiting', 'blocked', 'done', 'zzz', ''];
const PRIO = ['low', 'medium', 'high', 'urgent', 'nope'];

function randSettings() {
  const s = {};
  if (chance(0.8)) s.scoring = {};
  if (s.scoring) {
    if (chance(0.7)) s.scoring.weights = { priority: pick([35, 0, 10, 50, 33.3, 100, 'x', null, -5]), deadline: pick([35, 0, 25, 50, 33.3, 12.5]), reminders: pick([20, 0, 10, 25, 300]), age: pick([10, 0, 5, 20, 0.4]) };
    if (chance(0.5)) s.scoring.noDueScore = pick([40, 0, 100, 55.5, 'abc', -3, 250]);
    if (chance(0.5)) s.scoring.ageCapDays = pick([90, 1, 30, 3650, 0, 99999, '45']);
    if (chance(0.4)) s.scoring.urgentThreshold = pick([70, 1, 100, 55, 0, 'z']);
    if (chance(0.4)) s.scoring.deadlineDecayDays = pick([7, 1, 14, 0.2, 'q']);
    if (chance(0.4)) s.scoring.reminderCurve = pick([3, 0.1, 1, 8, 'k']);
  }
  if (chance(0.6)) {
    s.statuses = [
      { id: 'todo', name: 'To do', color: '#6B7280', isClosed: false, ...(chance(0.5) ? { scoreValue: pick([10, 7, 5, 1, 99, 0, 'abc', 4.5, 4.4, '6', null]) } : {}) },
      { id: 'doing', name: 'Doing', color: '#3B82F6', isClosed: pick([false, false, 'false', 'true']), ...(chance(0.5) ? { scoreValue: pick([10, 3, 8.5, 2.5, 6.6]) } : {}) },
      { id: 'done', name: 'Done', color: pick(['#10B981', 'red', '#12345G', '']), isClosed: true, ...(chance(0.3) ? { scoreValue: 5 } : {}) },
    ];
    if (chance(0.3)) s.statuses.push({ id: 'todo', name: 'dup', color: '#000000', isClosed: false });
    if (chance(0.2)) s.statuses.push({ id: 'x', name: 'to do', color: '#000000', isClosed: false });
  }
  if (chance(0.6)) {
    s.priorities = [
      { id: 'low', name: 'Low', value: pick([1, 0, 'a', 2]), color: '#6B7280' },
      { id: 'high', name: 'High', value: pick([3, 10, 3.5]), color: '#F97316' },
      { id: 'mid', name: 'Mid', value: 2, color: pick(['#EAB308', 'bad']) },
    ];
    if (chance(0.2)) s.priorities = [{ id: 'only', name: 'Only', value: 1, color: '#6B7280' }];
  }
  if (chance(0.5)) s.referents = pick([[{ id: 'r1', name: 'Ann' }], [{ id: 'r1', name: 'Ann' }, { id: 'r2', name: 'ann' }, { id: '', name: 'Zed' }], { id: 'r9', name: 'Single' }, null, [{ id: 'r1' }]]);
  if (chance(0.4)) s.projects = pick([[{ id: 'p1', name: 'Alpha' }], null, { id: 'p2', name: 'Solo' }, [{ id: 'p1', name: 'x' }, { id: 'p1', name: 'y' }]]);
  if (chance(0.4)) s.clients = pick([[{ id: 'c1', name: 'Acme' }], null, { id: 'c2', name: 'Solo' }]);
  if (chance(0.7)) s.language = pick(['en', 'it', 'xx', 'IT', '']);
  if (chance(0.7)) s.theme = pick(['dark', 'light', 'blue', 'LIGHT']);
  if (chance(0.6)) s.dateFormat = pick(['dd/MM/yyyy', 'yyyy-MM-dd', 'MM/dd/yyyy', 'dd MMM yyyy', 'd MMMM yyyy', 'bad', 'DD/MM/YYYY']);
  if (chance(0.6)) s.codePrefix = pick(['TSK', 'dev', 'A1', 'way-too-long-prefix', '', '!!', ' ab ']);
  if (chance(0.6)) s.nextCodeNumber = pick([1001, 1, 5, 99999999, 'x', -4, 0, '77', 12.5]);
  if (chance(0.6)) s.userName = pick(['Ann', '', '  Bob  ', 'x'.repeat(90), null]);
  if (chance(0.6)) s.maxBackups = pick([30, 5, 500, 4, 501, 'a', 7.5, '12']);
  if (chance(0.5)) s.openOnStartup = pick([true, false, 'true', 'false', 'yes', 1]);
  if (chance(0.5)) s.hideOnClose = pick([true, false, 'true', 'false', 'yes', 0]);
  if (chance(0.5)) s.preferencesVersion = pick([1, 2, 3, 'a', 0, null]);
  if (chance(0.3)) s.lastRunVersion = pick(['1.0.8', '', null, 3]);
  if (chance(0.3)) s.version = pick([1, 2]);
  return s;
}

function randDate(kind) {
  const d = off(int(-120, 120));
  switch (kind ?? int(0, 11)) {
    case 0: return null;
    case 1: return iso(d);
    case 2: return isoT(d);
    case 3: return `${iso(d)}T${pad(int(0, 23))}:${pad(int(0, 59))}:00Z`;
    case 4: return `${iso(d)}T${pad(int(0, 23))}:${pad(int(0, 59))}:00+02:00`;
    case 5: return 'non-una-data';
    case 6: return '2026-13-45';
    case 7: return '';
    case 8: return `/Date(${new Date(d).getTime()})/`;
    case 9: return `${pad(d.getMonth() + 1)}/${pad(d.getDate())}/${d.getFullYear()}`;
    case 10: return `${iso(d)} ${pad(int(0, 23))}:${pad(int(0, 59))}`;
    default: return iso(d);
  }
}

const TITLES = ['Fix bug', '  spaced  ', '', 'Ünïcode è à', 'x'.repeat(260), 'Normal task', '   '];
const CODES = ['TSK-1001', 'dev-7', '', 'DEV-7', 'a b', '  Z-1  ', 'TSK-1001'];

function randTodo() {
  const n = pick([0, 0, 1, 2, 3, 5]);
  const arr = [];
  for (let i = 0; i < n; i++) {
    arr.push({ id: pick(['t1', 't2', 't1', '', 'x']), text: pick(['uno', '  due  ', '', '   ', 'x'.repeat(230), 'tre']), done: pick([true, false, 'true', 'false', 'maybe', 1, null]) });
    if (chance(0.1)) arr.push(pick([null, 5, 'str']));
  }
  if (n === 1 && chance(0.4)) return arr[0];
  return chance(0.1) ? null : arr;
}

function randTask(i) {
  const t = {};
  if (chance(0.85)) t.id = pick([`id${i}`, `id${i}`, `ID${i}`, 'dup', 'dup', '']);
  if (chance(0.95)) t.code = pick(CODES);
  if (chance(0.95)) t.title = pick(TITLES);
  if (chance(0.5)) t.description = pick(['', 'desc', null, 5]);
  if (chance(0.6)) t.referent = pick(['Ann', '  Bob ', '', null]);
  if (chance(0.5)) t.project = pick(['Alpha', '', null, '  Beta  ']);
  if (chance(0.5)) t.client = pick(['Acme', '', null]);
  if (chance(0.5)) t.link = pick(['', 'https://example.test/a?b=1', 'http://x.y', 'javascript:alert(1)', 'ftp://h/f', 'https://', 'not a url', '  https://trim.me  ', 'https://example.test/' + 'a'.repeat(2050), 'HTTPS://UPPER.CASE/x', 'https://host with space/']);
  if (chance(0.7)) t.statusId = pick(STATUS);
  if (chance(0.7)) t.priorityId = pick(PRIO);
  if (chance(0.8)) t.createdAt = randDate();
  if (chance(0.6)) t.updatedAt = randDate();
  if (chance(0.8)) t.dueDate = randDate();
  if (chance(0.7)) t.reminders = pick([0, 1, 2, -4, '3', 'abc', 2.5, null, 7, '2.0', ' 4 ', true]);
  if (chance(0.4)) t.lastReminderAt = randDate();
  if (chance(0.4)) t.completedAt = randDate();
  if (chance(0.5)) t.todos = randTodo();
  if (chance(0.3)) t.score = pick([50, null, 'x']);
  return t;
}

const inputs = { today: TODAY };

// ---- score
inputs.score = [];
for (let i = 0; i < 400; i++) {
  inputs.score.push({
    settings: i % 4 === 0 ? {} : randSettings(),
    task: {
      priorityId: pick(PRIO), statusId: pick(STATUS), dueDate: randDate(), reminders: pick([0, 1, 2, 3, 5, 10, 50, '4', 2.5, 3.5, -1, null, '7']),
      createdAt: randDate(),
    },
  });
}

// ---- settings repair
inputs.settings = [{}, null, 'garbage', []].map((x) => ({ raw: x }));
for (let i = 0; i < 120; i++) inputs.settings.push({ raw: randSettings() });

// ---- weights
inputs.weights = [[35, 35, 20, 10], [1, 1, 1, 1], [50, 50, 50, 50], [0, 0, 0, 0], [33.3, 33.3, 33.3, 0.1], [100, 0, 0, 0], [0.5, 0.5, 0.5, 0.5], [99.99, 0.01, 0, 0], [-5, 10, 20, 30], [1e9, 1, 1, 1], [12.5, 12.5, 12.5, 12.5], [33, 33, 34, 0], [0.1, 0.2, 0.3, 0.4], [7, 7, 7, 7]];
for (let i = 0; i < 150; i++) inputs.weights.push([0, 0, 0, 0].map(() => pick([int(0, 100), int(0, 1000) / 10, int(0, 3), int(0, 100) / 7])));

// ---- tasks repair (against a repaired settings object)
inputs.tasks = [];
for (let i = 0; i < 80; i++) {
  const raw = []; const n = pick([0, 1, 2, 3, 5, 8]);
  for (let k = 0; k < n; k++) raw.push(randTask(k));
  if (chance(0.1)) raw.push(null, 'str', 5);
  inputs.tasks.push({ settings: i % 3 === 0 ? {} : randSettings(), raw });
}

// ---- history repair
inputs.history = [];
for (let i = 0; i < 40; i++) {
  const raw = []; const n = pick([0, 1, 3, 6]);
  for (let k = 0; k < n; k++) {
    const e = {};
    if (chance(0.8)) e.id = pick(['h1', 'h2', '', 'h1']);
    if (chance(0.8)) e.taskId = pick(['a', 'b', '']);
    if (chance(0.7)) e.code = pick(['X-1', '']);
    if (chance(0.9)) e.at = randDate();
    if (chance(0.7)) e.type = pick(['creato', 'stato', 'modificato', '']);
    if (chance(0.7)) e.text = pick(['t', '', 5]);
    raw.push(e);
  }
  inputs.history.push(chance(0.15) && raw.length === 1 ? raw[0] : raw);
}

// ---- to-do lists
inputs.todos = [];
for (let i = 0; i < 80; i++) inputs.todos.push(randTodo());
inputs.todos.push(Array.from({ length: 130 }, (_, k) => ({ id: 'i' + (k % 7), text: 'voce ' + k, done: k % 3 === 0 })));

// ---- today state
inputs.todayState = [];
for (let i = 0; i < 50; i++) {
  const items = []; const n = pick([0, 1, 3, 5]);
  for (let k = 0; k < n; k++) {
    const it = {};
    if (chance(0.8)) it.id = pick(['i1', 'i2', '', 'i1', 'i3']);
    if (chance(0.5)) { it.taskId = pick(['a', 'b', '']); it.todoId = pick(['t1', 't2', '']); }
    if (chance(0.6)) it.text = pick(['x', '  y  ', '', 'z'.repeat(230)]);
    if (chance(0.6)) it.done = pick([true, false, 'true', 'x']);
    if (chance(0.6)) it.archived = pick([true, false, 'true', 'x', null]);
    if (chance(0.5)) it.addedAt = randDate();
    if (chance(0.5)) it.archivedAt = randDate();
    items.push(it);
  }
  const raw = {};
  if (chance(0.8)) raw.rollDate = randDate();
  if (chance(0.9)) raw.items = chance(0.15) && items.length === 1 ? items[0] : items;
  inputs.todayState.push(chance(0.1) ? null : raw);
}

// ---- dates
inputs.dateFormats = ['dd/MM/yyyy', 'yyyy-MM-dd', 'MM/dd/yyyy', 'dd MMM yyyy', 'd MMMM yyyy'];
inputs.formatDates = [];
for (let i = 0; i < 60; i++) inputs.formatDates.push(isoT(off(int(-4000, 4000))));
inputs.formatDates.push('2026-03-09T00:00:00', '2026-12-31T23:59:59', '2024-02-29T12:00:00', '2026-01-01T00:00:00');
inputs.parse = [];
const texts = ['09/03/2026', '9/3/2026', '2026-03-09', '09-03-2026', '09.03.2026', '3/9/2026', '03/09/2026', '9 marzo 2026', '09 mar 2026', '9 March 2026', '09 Mar 2026', '09 sep 2026', '09 set 2026', '9 SEPTEMBER 2026', '31/02/2026', '29/02/2024', '29/02/2023', '00/01/2026', '1/13/2026', '2026/03/09', '09/03/26', '09/03/2026 10:00', '  09/03/2026  ', '', 'pippo', '9 dicembre 2026', '9 dic 2026', '09 sept 2026', '09 Sep. 2026', '1 gennaio 2026', '01 gen 2026', '0001-01-01', '9999-12-31', '10000-01-01', '2026-3-9', '2026-03-9', '9/03/2026', '09/3/2026', '09 Mär 2026', '09 maggio 2026', '09 May 2026', '09 mag 2026'];
for (const f of [...inputs.dateFormats, 'bad']) for (const tx of texts) inputs.parse.push([tx, f]);
inputs.parse.push(['09/03/2026', null]);

// ---- links
inputs.links = ['', ' ', 'http://example.test', 'https://example.test/a?b=c#d', 'javascript:alert(1)', 'ftp://example.test', 'https://', 'http:///x', 'file:///c:/x', 'mailto:a@b.c', 'example.test', '//example.test', 'https://exa mple.test', 'HTTP://EXAMPLE.TEST', 'https://user:pw@host/', 'https://[::1]/x', 'https://127.0.0.1:8080/', 'https://é.test/', 'https://example.test/' + 'a'.repeat(2049), 'https://example.test/' + 'a'.repeat(2020), '  https://padded.test  ', 'https://a', 'http:example.test', 'https:/example.test', 'https://exa_mple.test', 'https://-bad.test', 'https://host:99999/', 'https://host:abc/', 'data:text/html,x', 'c:\\temp\\x', '\\\\server\\share', 'http://localhost', 'https://x.y/%zz', 'https://x.y/a b'];

// ---- name lists (culture sort)
inputs.lists = [];
const NAMES = ['Anna', 'anna', 'Àlex', 'Alex', 'Zoe', 'zoe', 'Émile', 'Emile', 'éclair', 'Eclair', 'Bob', 'bob', 'ärger', 'Arger', 'Ösel', 'Osel', 'ñandú', 'Nandu', 'a-b', 'ab', 'a b', 'A_B', '10', '2', '9 x', 'x 10', 'Mario Rossi', 'mario rossi', 'MARIO ROSSI', 'Straße', 'Strasse', 'ß', 'ss', 'İstanbul', 'Istanbul', 'ı', 'i', 'œuf', 'oeuf', 'æ', 'ae', "o'neil", 'oneil', '-dash', '.dot', '(par)', '1abc', 'abc1', 'ZZ', 'zz'];
for (let i = 0; i < 40; i++) {
  const n = int(1, 14);
  const settingsNames = Array.from({ length: int(0, 6) }, () => pick(NAMES));
  const taskNames = Array.from({ length: n }, () => pick(NAMES));
  inputs.lists.push({ settingsNames, taskNames, lang: pick(['en', 'it']) });
}

// ---- codes
inputs.codes = [];
for (let i = 0; i < 40; i++) {
  const prefix = pick(['TSK', 'DEV', 'A1', 'x.y']);
  const codes = Array.from({ length: int(0, 8) }, () => pick([`${prefix}-${int(1, 20)}`, `${prefix.toLowerCase()}-${int(1, 20)}`, 'OTHER-5', `${prefix}-0${int(1, 9)}`, `${prefix}-${int(990, 1010)}`, `${prefix}-99999999999`]));
  inputs.codes.push({ prefix, next: pick([1, 1001, 5, 12, 1000]), codes });
}

// ---- task input validation
inputs.validate = [];
for (let i = 0; i < 120; i++) {
  const inp = {
    Code: pick(['TSK-1', 'tsk-1', '', 'bad code!', 'A'.repeat(26), 'ok_1.2/3', '-x', ' padded ', 'TSK-2']),
    Title: pick(['t', '', '   ', 'x'.repeat(201), 'x'.repeat(200)]),
    Description: pick(['', 'd', 'x'.repeat(10001), 'x'.repeat(10000)]),
    Referent: pick(['', 'Ann', 'x'.repeat(81), 'x'.repeat(80)]),
    Project: pick(['', 'P', 'x'.repeat(81)]), Client: pick(['', 'C', 'x'.repeat(81)]),
    Link: pick(['', 'https://ok.test', 'javascript:x', 'not a url']),
    StatusId: pick(['todo', 'done', 'nope', '']), PriorityId: pick(['low', 'high', 'nope', '']),
  };
  if (chance(0.4)) inp.Todos = pick([[{ text: 'a' }], Array.from({ length: 101 }, () => ({ text: 'a' })), [{ text: 'x'.repeat(201) }], [null, { text: 'ok' }], []]);
  inputs.validate.push({ input: inp, except: pick(['', 'id-1', 'id-2']) });
}

// ---- due hints / urgent / overdue
inputs.hints = Array.from({ length: 40 }, () => randDate()).concat([null, '']);

fs.mkdirSync(new URL('../fixtures/', import.meta.url), { recursive: true });
// PowerShell 5.1 ConvertTo-Json writes dates as \/Date(ms)\/ and ConvertFrom-Json turns them into DateTime: use the same text in the inputs
const text = JSON.stringify(inputs).replace(/"\/Date\((-?\d+)\)\/"/g, '"\\/Date($1)\\/"');
fs.writeFileSync(new URL('../fixtures/diff-inputs.json', import.meta.url), text);
console.log('cases:', Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, Array.isArray(v) ? v.length : 1])));
