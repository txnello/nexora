// app.js - application state and operations (port of Tasks.ps1, Config.ps1, Storage.ps1 and the data logic of Ui.ps1).
// The App holds the state in memory and talks to a `store` (see docs/TECHNICAL.md, "Store contract"): in Electron the store is
// the preload bridge to the main process, in the browser preview it is a localStorage implementation, in the tests a FileStore.
// No DOM / Electron / Node dependencies.
import { t, setLanguage, getLanguage, nameCollator } from './i18n.js';
import {
  newId, toArray, getProp, hasProp, str, eqi, lc, psBool, tryParseInt, parseDateValue, formatIsoDate, formatIsoDateTime, dateOnly, roundEven, psSort, psSortUnique, compareValues,
} from './utils.js';
import { updateAllScores, getScoreBreakdown, testStatusClosed, testTaskUrgent, testTaskOverdue } from './priority.js';
import {
  getDefaultSettings, repairSettings, convertDefaultNames, getDateFormats, getBoundedNumber, getNormalizedWeights, toInt,
  assertValidName, assertValidScoreValue, formatAppDate, DATE_FORMATS,
} from './config.js';
import * as T from './tasks.js';
import { mergeAppData } from './merge.js';
import { buildFolderName, expiredFolderTasks, repairRetentionDays, isValidFolderName, MIN_RETENTION_DAYS } from './folders.js';

const HISTORY_MAX = 10000;

export class App {
  /**
   * @param {object} store persistence (readJson, writeJson, createSnapshot, listSnapshots, deleteSnapshot, ...)
   * @param {object} [opts] { clock: () => Date, system: { setOpenAtLogin(enabled) } }
   */
  constructor(store, opts = {}) {
    this.store = store;
    this.clock = opts.clock || (() => new Date());
    this.system = opts.system || { setOpenAtLogin: async () => {} };
    this.state = null;
    this.log = opts.log || (() => {});
  }

  now() { return this.clock(); }
  get settings() { return this.state.settings; }

  // ------------------------------------------------------------------ State persistence

  async saveSettings() { await this.store.writeJson('settings.json', this.state.settings); }

  async saveTasks() {
    // Today's to-dos live in the same file (field 'today'); first drop the linked items whose task / to-do is gone or completed
    const today = this.state.today;
    if (today) T.syncTodayItems(this.state);
    const obj = { version: 1, tasks: this.state.tasks };
    if (today) obj.today = today;
    await this.store.writeJson('tasks.json', obj);
  }

  async saveHistory() {
    const h = this.state.history;
    if (h.length > HISTORY_MAX) h.splice(0, h.length - HISTORY_MAX);
    await this.store.writeJson('history.json', { version: 1, entries: h });
  }

  async updateAllScoresAndSave() {
    updateAllScores(this.state, this.now());
    await this.saveTasks();
  }

  // ------------------------------------------------------------------ Loading

  /** Initialize-AppState: loads (or creates) the data. Warnings are in state.warnings. */
  async init() {
    const warnings = [];
    const rs = await this.store.readJson('settings.json');
    const rt = await this.store.readJson('tasks.json');
    const rh = await this.store.readJson('history.json');
    for (const r of [rs, rt, rh]) {
      if (r.warning === 'restored') warnings.push(t('{0} was not valid: the last safety copy (.bak) was restored.', r.name));
      else if (r.warning === 'unusable') warnings.push(t('{0} was not valid and no usable safety copy exists: starting from scratch (the original file is kept in Data\\Backups).', r.name));
    }
    const now = this.now();
    const settings = repairSettings(rs.data);
    const tasks = T.repairTasks(getProp(rt.data, 'tasks', []), settings, now);
    const hist = T.repairHistory(getProp(rh.data, 'entries', []));

    const beforeReferentCount = settings.referents.length;
    this._addMissingNames(settings.referents, tasks, 'referent', 'rf');
    const beforeProjectCount = settings.projects.length;
    this._addMissingNames(settings.projects, tasks, 'project', 'pj');
    const beforeClientCount = settings.clients.length;
    this._addMissingNames(settings.clients, tasks, 'client', 'cl');

    this.state = {
      settings, tasks, history: hist,
      today: T.convertToTodayState(getProp(rt.data, 'today', null), now),
      warnings, lastScoreDay: dateOnly(now),
    };
    updateAllScores(this.state, now);
    // linked items whose task is gone/completed are dropped, and a new day since the last run archives yesterday's items
    let todayChanged = T.syncTodayItems(this.state);
    if (await this.rollToday()) todayChanged = false; // the roll already saved
    // on first launch (or after a restore) creates the missing files; saves preferences schema migrations
    if (rs.source !== 'main' || getProp(rs.data, 'language') === null || getProp(rs.data, 'openOnStartup') === null ||
      getProp(rs.data, 'hideOnClose') === null || getBoundedNumber(getProp(rs.data, 'preferencesVersion', 1), 1, 1, 2) < 2 ||
      settings.referents.length !== beforeReferentCount || settings.projects.length !== beforeProjectCount ||
      settings.clients.length !== beforeClientCount) await this.saveSettings();
    if (rt.source !== 'main' || tasks.length !== toArray(getProp(rt.data, 'tasks', [])).length || todayChanged) await this.saveTasks();
    if (rh.source !== 'main') await this.saveHistory();
    return this.state;
  }

  _addMissingNames(list, tasks, field, prefix) {
    const col = nameCollator();
    const uniq = psSortUnique(tasks.map((x) => String(x[field]).trim()).filter(Boolean), (a, b) => col.compare(a, b));
    for (const name of uniq) {
      if (!list.some((x) => eqi(x.name, name))) list.push({ id: prefix + newId().substring(0, 8), name });
    }
  }

  async reload() { return this.init(); }

  // ------------------------------------------------------------------ History

  addHistoryEntry(task, type, text) {
    this.state.history.push({ id: newId(), taskId: task.id, code: task.code, at: formatIsoDateTime(this.now()), type, text });
  }

  getTaskHistory(taskId) {
    const list = this.state.history.filter((x) => eqi(x.taskId, taskId));
    return psSort(list, (a, b) => compareValues(b.at, a.at)); // Sort-Object at -Descending
  }

  // ------------------------------------------------------------------ Lookups (shortcuts)

  getTaskById(id) { return T.getTaskById(this.state, id); }
  getStatusById(id) { return T.getStatusById(this.state, id); }
  getPriorityById(id) { return T.getPriorityById(this.state, id); }
  getReferentById(id) { return T.getReferentById(this.state, id); }
  getProjectById(id) { return T.getProjectById(this.state, id); }
  getClientById(id) { return T.getClientById(this.state, id); }
  getReferents() { return T.getReferents(this.state); }
  getProjects() { return T.getProjects(this.state); }
  getClients() { return T.getClients(this.state); }
  getDashboardStats() { return T.getDashboardStats(this.state, this.now()); }
  getNextTaskCode() { return T.getNextTaskCode(this.state); }
  getDefaultTaskInput() { return T.getDefaultTaskInput(this.state); }
  testTaskInput(input, exceptId = '') { return T.testTaskInput(this.state, input, exceptId); }
  getScoreBreakdown(task) { return getScoreBreakdown(task, this.state.settings, this.now()); }

  // ------------------------------------------------------------------ Statuses

  async addStatus(name, color = '#6B7280', isClosed = false, scoreValue = 10) {
    const sts = this.state.settings.statuses;
    assertValidName(name, sts, '', 'status');
    if (!/^#[0-9A-Fa-f]{6}$/.test(color)) throw new Error(t('Invalid color (use the #RRGGBB format).'));
    const sv = assertValidScoreValue(scoreValue);
    const s = { id: 'st' + newId().substring(0, 8), name: String(name).trim(), color: color.toUpperCase(), isClosed, scoreValue: sv };
    sts.push(s);
    await this.saveSettings(); await this.updateAllScoresAndSave();
    return s;
  }

  async updateStatus(id, name, color, isClosed, scoreValue = null) {
    const sts = this.state.settings.statuses;
    const s = this.getStatusById(id);
    if (!s) throw new Error(t('Status not found.'));
    assertValidName(name, sts, id, 'status');
    if (!/^#[0-9A-Fa-f]{6}$/.test(color)) throw new Error(t('Invalid color (use the #RRGGBB format).'));
    if (scoreValue !== null && scoreValue !== undefined) s.scoreValue = assertValidScoreValue(scoreValue); // statuses of older files have no such property
    if (!s.isClosed && isClosed) {
      if (!sts.some((x) => !eqi(x.id, id) && !x.isClosed)) throw new Error(t('There must be at least one open status.'));
    }
    const wasClosed = !!s.isClosed;
    s.name = String(name).trim(); s.color = color.toUpperCase(); s.isClosed = isClosed;
    if (wasClosed !== isClosed) {
      // aligns the completion date of tasks in this status
      for (const task of this.state.tasks) {
        if (eqi(task.statusId, id)) {
          if (isClosed && !task.completedAt) task.completedAt = formatIsoDateTime(this.now());
          if (!isClosed) task.completedAt = null;
        }
      }
    }
    await this.saveSettings(); await this.updateAllScoresAndSave();
  }

  /** Returns { Moved, TargetName }. */
  async removeStatus(id) {
    const sts = this.state.settings.statuses;
    const s = this.getStatusById(id);
    if (!s) throw new Error(t('Status not found.'));
    if (sts.length <= 1) throw new Error(t('You cannot delete the last status.'));
    const others = sts.filter((x) => !eqi(x.id, id));
    if (!others.some((x) => !x.isClosed)) throw new Error(t('There must be at least one open status.'));
    const target = others.find((x) => x.isClosed === s.isClosed) || others[0];
    await this.store.createSnapshot('pre-delete-status');
    let moved = 0;
    for (const task of this.state.tasks) {
      if (eqi(task.statusId, id)) {
        task.statusId = target.id; moved++;
        if (target.isClosed && !task.completedAt) task.completedAt = formatIsoDateTime(this.now());
        if (!target.isClosed) task.completedAt = null;
      }
    }
    sts.splice(sts.indexOf(s), 1);
    await this.saveSettings(); await this.updateAllScoresAndSave();
    return { Moved: moved, TargetName: target.name };
  }

  async moveStatus(id, direction) { await this._moveIn(this.state.settings.statuses, id, direction); }

  async _moveIn(list, id, direction) {
    const item = list.find((x) => eqi(x.id, id));
    if (!item) return;
    const i = list.indexOf(item); const j = i + direction;
    if (j < 0 || j >= list.length) return;
    list.splice(i, 1); list.splice(j, 0, item);
    await this.saveSettings();
  }

  // ------------------------------------------------------------------ Owners, projects, clients (same model)

  _assertValidSimpleName(kind, name, exceptId = '') {
    const cfg = {
      owner: { list: this.state.settings.referents, tooLong: 'The owner cannot exceed 80 characters.', dup: 'An owner named "{0}" already exists.' },
      project: { list: this.state.settings.projects, tooLong: 'The project cannot exceed 80 characters.', dup: 'A project named "{0}" already exists.' },
      client: { list: this.state.settings.clients, tooLong: 'The client cannot exceed 80 characters.', dup: 'A client named "{0}" already exists.' },
    }[kind];
    const n = String(name).trim();
    if (n.length === 0) throw new Error(t('The name is required.'));
    if (n.length > 80) throw new Error(t(cfg.tooLong));
    if (cfg.list.some((x) => !eqi(x.id, exceptId) && eqi(x.name, n))) throw new Error(t(cfg.dup, n));
  }

  async addReferent(name) {
    this._assertValidSimpleName('owner', name);
    const r = { id: 'rf' + newId().substring(0, 8), name: String(name).trim() };
    this.state.settings.referents.push(r);
    await this.saveSettings();
    return r;
  }

  async updateReferent(id, name) {
    const r = this.getReferentById(id);
    if (!r) throw new Error(t('Owner not found.'));
    this._assertValidSimpleName('owner', name, id);
    const oldName = r.name;
    r.name = String(name).trim();
    for (const task of this.state.tasks) if (eqi(task.referent, oldName)) task.referent = r.name;
    await this.saveSettings(); await this.saveTasks();
  }

  async removeReferent(id) {
    const refs = this.state.settings.referents;
    const r = this.getReferentById(id);
    if (!r) throw new Error(t('Owner not found.'));
    const others = refs.filter((x) => !eqi(x.id, id));
    const target = others.length > 0 ? others[0].name : '';
    await this.store.createSnapshot('pre-delete-owner');
    let moved = 0;
    for (const task of this.state.tasks) if (eqi(task.referent, r.name)) { task.referent = target; moved++; }
    refs.splice(refs.indexOf(r), 1);
    await this.saveSettings(); await this.saveTasks();
    return { Moved: moved, TargetName: target };
  }

  async moveReferent(id, direction) { await this._moveIn(this.state.settings.referents, id, direction); }

  async addProject(name) {
    this._assertValidSimpleName('project', name);
    const p = { id: 'pj' + newId().substring(0, 8), name: String(name).trim() };
    this.state.settings.projects.push(p);
    await this.saveSettings();
    return p;
  }

  async updateProject(id, name) {
    const p = this.getProjectById(id);
    if (!p) throw new Error(t('Project not found.'));
    this._assertValidSimpleName('project', name, id);
    const oldName = p.name;
    p.name = String(name).trim();
    for (const task of this.state.tasks) if (eqi(task.project, oldName)) task.project = p.name;
    await this.saveSettings(); await this.saveTasks();
  }

  async removeProject(id) {
    const projs = this.state.settings.projects;
    const p = this.getProjectById(id);
    if (!p) throw new Error(t('Project not found.'));
    await this.store.createSnapshot('pre-delete-project');
    let moved = 0;
    for (const task of this.state.tasks) if (eqi(task.project, p.name)) { task.project = ''; moved++; }
    projs.splice(projs.indexOf(p), 1);
    await this.saveSettings(); await this.saveTasks();
    return { Moved: moved };
  }

  async moveProject(id, direction) { await this._moveIn(this.state.settings.projects, id, direction); }

  async addClient(name) {
    this._assertValidSimpleName('client', name);
    const c = { id: 'cl' + newId().substring(0, 8), name: String(name).trim() };
    this.state.settings.clients.push(c);
    await this.saveSettings();
    return c;
  }

  async updateClient(id, name) {
    const c = this.getClientById(id);
    if (!c) throw new Error(t('Client not found.'));
    this._assertValidSimpleName('client', name, id);
    const oldName = c.name;
    c.name = String(name).trim();
    for (const task of this.state.tasks) if (eqi(task.client, oldName)) task.client = c.name;
    await this.saveSettings(); await this.saveTasks();
  }

  async removeClient(id) {
    const clis = this.state.settings.clients;
    const c = this.getClientById(id);
    if (!c) throw new Error(t('Client not found.'));
    await this.store.createSnapshot('pre-delete-client');
    let moved = 0;
    for (const task of this.state.tasks) if (eqi(task.client, c.name)) { task.client = ''; moved++; }
    clis.splice(clis.indexOf(c), 1);
    await this.saveSettings(); await this.saveTasks();
    return { Moved: moved };
  }

  async moveClient(id, direction) { await this._moveIn(this.state.settings.clients, id, direction); }

  // ------------------------------------------------------------------ Priorities

  async addPriorityLevel(name, value, color = '#6B7280') {
    const pr = this.state.settings.priorities;
    assertValidName(name, pr, '', 'priority');
    if (!/^#[0-9A-Fa-f]{6}$/.test(color)) throw new Error(t('Invalid color (use the #RRGGBB format).'));
    const p = { id: 'pr' + newId().substring(0, 8), name: String(name).trim(), value: Number(value), color: color.toUpperCase() };
    pr.push(p);
    await this.saveSettings(); await this.updateAllScoresAndSave();
    return p;
  }

  async updatePriorityLevel(id, name, value, color) {
    const pr = this.state.settings.priorities;
    const p = this.getPriorityById(id);
    if (!p) throw new Error(t('Priority level not found.'));
    assertValidName(name, pr, id, 'priority');
    if (!/^#[0-9A-Fa-f]{6}$/.test(color)) throw new Error(t('Invalid color (use the #RRGGBB format).'));
    p.name = String(name).trim(); p.value = Number(value); p.color = color.toUpperCase();
    await this.saveSettings(); await this.updateAllScoresAndSave();
  }

  async removePriorityLevel(id) {
    const pr = this.state.settings.priorities;
    const p = this.getPriorityById(id);
    if (!p) throw new Error(t('Priority level not found.'));
    if (pr.length <= 1) throw new Error(t('You cannot delete the last priority level.'));
    // tasks are moved to the level with the nearest value
    const target = psSort(pr.filter((x) => !eqi(x.id, id)), (a, b) => compareValues(Math.abs(Number(a.value) - Number(p.value)), Math.abs(Number(b.value) - Number(p.value))))[0];
    await this.store.createSnapshot('pre-delete-priority');
    let moved = 0;
    for (const task of this.state.tasks) if (eqi(task.priorityId, id)) { task.priorityId = target.id; moved++; }
    pr.splice(pr.indexOf(p), 1);
    await this.saveSettings(); await this.updateAllScoresAndSave();
    return { Moved: moved, TargetName: target.name };
  }

  // ------------------------------------------------------------------ Weights and other settings

  async setScoringWeights(priority, deadline, reminders, age) {
    const n = getNormalizedWeights([priority, deadline, reminders, age]);
    this.state.settings.scoring.weights = { priority: n[0], deadline: n[1], reminders: n[2], age: n[3] };
    await this.saveSettings(); await this.updateAllScoresAndSave();
  }

  async setScoringParameters(noDueScore, ageCapDays, urgentThreshold) {
    const sc = this.state.settings.scoring;
    sc.noDueScore = getBoundedNumber(noDueScore, 40, 0, 100);
    sc.ageCapDays = getBoundedNumber(ageCapDays, 90, 1, 3650);
    sc.urgentThreshold = getBoundedNumber(urgentThreshold, 70, 1, 100);
    await this.saveSettings(); await this.updateAllScoresAndSave();
  }

  async resetScoringDefaults() {
    this.state.settings.scoring = getDefaultSettings().scoring;
    await this.saveSettings(); await this.updateAllScoresAndSave();
  }

  /** A name is required to use NEXORA ("My tasks", default owner): the question is asked whenever it is missing. */
  testUserNamePromptNeeded() { return String(this.state.settings.userName ?? '').trim() === ''; }

  async setUserNameFromPrompt(name) {
    const n = String(name).trim();
    if (n.length === 0) throw new Error(t('The name is required.'));
    if (n.length > 80) throw new Error(t('The name cannot exceed 80 characters.'));
    this.state.settings.userName = n;
    await this.saveSettings();
  }

  async setAppStartupPreferences(openOnStartup = this.state.settings.openOnStartup, hideOnClose = this.state.settings.hideOnClose) {
    const s = this.state.settings;
    const startupChanged = openOnStartup !== !!s.openOnStartup;
    s.openOnStartup = openOnStartup;
    s.hideOnClose = hideOnClose;
    s.preferencesVersion = 2;
    await this.saveSettings();
    if (startupChanged) await this.system.setOpenAtLogin(openOnStartup);
  }

  async setAppPreferences({ theme, dateFormat, codePrefix, userName, maxBackups, language = '', openOnStartup, hideOnClose, weekStart }) {
    const s = this.state.settings;
    if (!['dark', 'light'].some((x) => eqi(x, theme))) throw new Error(t('Invalid theme.'));
    if (!getDateFormats().some((x) => eqi(x, dateFormat))) throw new Error(t('Invalid date format.'));
    if (weekStart !== undefined && !(Number.isInteger(weekStart) && weekStart >= 0 && weekStart <= 6)) throw new Error(t('Invalid first day of the week.'));
    const pre = String(codePrefix).trim().toUpperCase();
    if (!/^[A-Z0-9]{1,10}$/.test(pre)) throw new Error(t('The code prefix must be 1-10 alphanumeric characters (A-Z, 0-9).'));
    if (language === '') language = s.language;
    if (!['en', 'it'].some((x) => eqi(x, language))) throw new Error(t('Invalid language.'));
    if (!eqi(language, s.language)) { s.language = language; convertDefaultNames(s, language); }
    s.theme = theme; s.dateFormat = dateFormat; s.codePrefix = pre;
    if (weekStart !== undefined) s.weekStart = weekStart;
    s.userName = String(userName).trim();
    s.maxBackups = Math.max(5, Math.min(500, Math.trunc(Number(maxBackups))));
    await this.setAppStartupPreferences(openOnStartup === undefined ? s.openOnStartup : openOnStartup, hideOnClose === undefined ? s.hideOnClose : hideOnClose);
  }

  // ------------------------------------------------------------------ Tasks CRUD

  async addTask(input) {
    const errs = this.testTaskInput(input);
    if (errs.length > 0) throw new Error(errs.join('\n'));
    const now = formatIsoDateTime(this.now());
    const closed = testStatusClosed(str(getProp(input, 'StatusId')), this.state.settings.statuses);
    let todos = [];
    if (hasProp(input, 'Todos')) todos = T.convertToTodoList(getProp(input, 'Todos', null));
    const task = {
      id: newId(), code: str(input.Code).trim(), title: str(input.Title).trim(),
      description: str(input.Description), referent: str(input.Referent).trim(),
      project: str(input.Project).trim(),
      client: str(input.Client).trim(),
      link: str(input.Link).trim(),
      folder: '', // project folder: created on request, never copied or inherited
      todos,
      statusId: input.StatusId, priorityId: input.PriorityId,
      createdAt: now, updatedAt: now, dueDate: formatIsoDate(input.DueDate),
      reminders: 0, lastReminderAt: null,
      completedAt: closed ? now : null, score: null,
    };
    this.state.tasks.push(task);
    const pre = this.state.settings.codePrefix;
    const m = new RegExp('^' + pre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '-(\\d+)$', 'i').exec(task.code);
    if (m) {
      const n = Number(m[1]) + 1;
      if (n > this.state.settings.nextCodeNumber) { this.state.settings.nextCodeNumber = n; await this.saveSettings(); }
    }
    this.addHistoryEntry(task, 'creato', t('Task created'));
    updateAllScores(this.state, this.now());
    await this.saveTasks(); await this.saveHistory();
    return task;
  }

  async updateTask(id, input) {
    const task = this.getTaskById(id);
    if (!task) throw new Error(t('Task not found (it may have been deleted).'));
    const errs = this.testTaskInput(input, id);
    if (errs.length > 0) throw new Error(errs.join('\n'));
    const s = this.state.settings;
    const changes = [];
    // an input without 'Todos' (older callers, status changes) must NOT clear the task's to-dos
    let newTodos = T.convertToTodoList(getProp(task, 'todos', null));
    if (hasProp(input, 'Todos')) newTodos = T.convertToTodoList(getProp(input, 'Todos', null));
    const nw = {
      code: str(input.Code).trim(), title: str(input.Title).trim(),
      description: str(input.Description), referent: str(input.Referent).trim(),
      link: hasProp(input, 'Link') ? str(input.Link).trim() : str(task.link),
      // an input without 'Project' / 'Client' (older callers) must NOT clear them
      project: hasProp(input, 'Project') ? str(input.Project).trim() : str(task.project).trim(),
      client: hasProp(input, 'Client') ? str(input.Client).trim() : str(task.client).trim(),
      statusId: input.StatusId, priorityId: input.PriorityId, dueDate: formatIsoDate(input.DueDate),
    };
    // PowerShell -ne on strings ignores case: the same comparison is used on purpose, so a case-only edit is ignored in both versions
    const ne = (a, b) => !eqi(str(a), str(b));
    if (ne(task.code, nw.code)) changes.push(t('Code: {0} -> {1}', task.code, nw.code));
    if (ne(task.title, nw.title)) changes.push(t('Title changed'));
    if (ne(task.description, nw.description)) changes.push(t('Description changed'));
    if (ne(task.link, nw.link)) changes.push(t('Link changed'));
    const todosChanged = ne(T.getTodoSignature(getProp(task, 'todos', null)), T.getTodoSignature(newTodos));
    if (todosChanged) {
      const doneCount = newTodos.filter((x) => x.done).length;
      changes.push(t('To-do list changed ({0}/{1} done)', doneCount, newTodos.length));
    }
    if (ne(task.referent, nw.referent)) changes.push(t('Owner: "{0}" -> "{1}"', task.referent, nw.referent));
    if (ne(task.client, nw.client)) changes.push(t('Client: "{0}" -> "{1}"', str(task.client), nw.client));
    if (ne(task.project, nw.project)) changes.push(t('Project: "{0}" -> "{1}"', str(task.project), nw.project));
    const statusChanged = ne(task.statusId, nw.statusId);
    if (statusChanged) changes.push(t('Status: {0} -> {1}', this.getStatusById(task.statusId).name, this.getStatusById(nw.statusId).name));
    if (ne(task.priorityId, nw.priorityId)) changes.push(t('Priority: {0} -> {1}', this.getPriorityById(task.priorityId).name, this.getPriorityById(nw.priorityId).name));
    if (ne(task.dueDate, nw.dueDate)) {
      const o = task.dueDate ? formatAppDate(task.dueDate, s) : t('none');
      const n = nw.dueDate ? formatAppDate(nw.dueDate, s) : t('none');
      changes.push(t('Due date: {0} -> {1}', o, n));
    }
    if (changes.length === 0) return task;

    const wasClosed = testStatusClosed(task.statusId, s.statuses);
    task.code = nw.code; task.title = nw.title; task.description = nw.description; task.referent = nw.referent; task.link = nw.link;
    task.project = nw.project; task.todos = newTodos; task.client = nw.client;
    task.statusId = nw.statusId; task.priorityId = nw.priorityId; task.dueDate = nw.dueDate;
    const now = formatIsoDateTime(this.now());
    task.updatedAt = now;
    const isClosed = testStatusClosed(task.statusId, s.statuses);
    if (isClosed && !wasClosed) task.completedAt = now;
    if (!isClosed) task.completedAt = null;
    this.addHistoryEntry(task, statusChanged ? 'stato' : 'modificato', changes.join('; '));
    updateAllScores(this.state, this.now());
    await this.saveTasks(); await this.saveHistory();
    return task;
  }

  async setTaskStatus(id, statusId) {
    const task = this.getTaskById(id);
    if (!task) throw new Error(t('Task not found.'));
    const input = {
      Code: task.code, Title: task.title, Description: task.description, Referent: task.referent, Project: str(task.project), Client: str(task.client), Link: task.link,
      StatusId: statusId, PriorityId: task.priorityId, DueDate: parseDateValue(task.dueDate),
    };
    return this.updateTask(id, input);
  }

  /** Status used by "Complete": the default 'done' status while it is still a closed one, otherwise the first closed status. */
  getDoneStatus() {
    const sts = this.state.settings.statuses;
    return sts.find((x) => eqi(x.id, 'done') && x.isClosed) || sts.find((x) => x.isClosed) || null;
  }

  async completeTask(id) {
    const task = this.getTaskById(id);
    if (!task) throw new Error(t('Task not found.'));
    const done = this.getDoneStatus();
    if (!done) throw new Error(t('There is no «closed» status to complete tasks with. Mark a status as closed in Settings.'));
    if (testStatusClosed(task.statusId, this.state.settings.statuses)) return task; // already completed: nothing to do
    return this.setTaskStatus(id, done.id);
  }

  _uniqueIds(ids) {
    const out = [];
    for (const x of toArray(ids)) if (str(x).trim() !== '' && !out.includes(x)) out.push(x);
    return out;
  }

  /** Bulk "Complete": already closed tasks are skipped. Returns the tasks actually completed. */
  async completeTasks(ids) {
    const unique = this._uniqueIds(ids);
    if (unique.length < 2) throw new Error(t('Select at least two tasks.'));
    for (const id of unique) if (!this.getTaskById(id)) throw new Error(t('Task not found.'));
    if (!this.getDoneStatus()) throw new Error(t('There is no «closed» status to complete tasks with. Mark a status as closed in Settings.'));
    const done = [];
    for (const id of unique) {
      const task = this.getTaskById(id);
      if (testStatusClosed(task.statusId, this.state.settings.statuses)) continue;
      done.push(await this.completeTask(id));
    }
    return done;
  }

  async removeTask(id) {
    const task = this.getTaskById(id);
    if (!task) throw new Error(t('Task not found.'));
    await this.store.createSnapshot('pre-delete');
    this.state.tasks.splice(this.state.tasks.indexOf(task), 1);
    // history is kept as a trace of the deletion
    this.addHistoryEntry(task, 'eliminato', t('Task deleted: {0}', task.title));
    updateAllScores(this.state, this.now());
    await this.saveTasks(); await this.saveHistory();
    await this._removeFolders([task]);
  }

  async removeTasks(ids) {
    const unique = this._uniqueIds(ids);
    if (unique.length < 2) throw new Error(t('Select at least two tasks.'));
    const tasks = [];
    for (const id of unique) {
      const task = this.getTaskById(id);
      if (!task) throw new Error(t('Task not found.'));
      tasks.push(task);
    }
    await this.store.createSnapshot('pre-delete');
    for (const task of tasks) {
      this.state.tasks.splice(this.state.tasks.indexOf(task), 1);
      this.addHistoryEntry(task, 'eliminato', t('Task deleted: {0}', task.title));
    }
    updateAllScores(this.state, this.now());
    await this.saveTasks(); await this.saveHistory();
    await this._removeFolders(tasks);
    return tasks.length;
  }

  async copyTask(id) {
    const task = this.getTaskById(id);
    if (!task) throw new Error(t('Task not found.'));
    const input = {
      Code: this.getNextTaskCode(), Title: t('{0} (copy)', task.title), Description: task.description, Referent: task.referent,
      Project: str(task.project), Client: str(task.client), Link: task.link,
      StatusId: task.statusId, PriorityId: task.priorityId, DueDate: parseDateValue(task.dueDate),
      // the copy keeps the to-do texts but starts with all of them unchecked
      Todos: toArray(getProp(task, 'todos', null)).filter(Boolean).map((x) => ({ id: newId(), text: x.text, done: false })),
    };
    const copy = await this.addTask(input);
    this.addHistoryEntry(copy, 'duplicato', t('Duplicated from {0}', task.code));
    await this.saveHistory();
    return copy;
  }

  async copyTasks(ids) {
    const unique = this._uniqueIds(ids);
    if (unique.length < 2) throw new Error(t('Select at least two tasks.'));
    for (const id of unique) if (!this.getTaskById(id)) throw new Error(t('Task not found.'));
    const copies = [];
    for (const id of unique) copies.push(await this.copyTask(id));
    return copies;
  }

  // ------------------------------------------------------------------ Reminders

  async addReminder(id) {
    const task = this.getTaskById(id);
    if (!task) throw new Error(t('Task not found.'));
    if (testStatusClosed(task.statusId, this.state.settings.statuses)) throw new Error(t('Reminders cannot be logged on a closed task.'));
    const now = formatIsoDateTime(this.now());
    task.reminders = Number(task.reminders) + 1;
    task.lastReminderAt = now;
    task.updatedAt = now;
    this.addHistoryEntry(task, 'sollecito', t('Reminder #{0} logged', task.reminders));
    updateAllScores(this.state, this.now());
    await this.saveTasks(); await this.saveHistory();
    return task;
  }

  /** Bulk reminder: closed tasks are skipped. Returns the tasks that received a reminder. */
  async addReminders(ids) {
    const unique = this._uniqueIds(ids);
    if (unique.length < 2) throw new Error(t('Select at least two tasks.'));
    for (const id of unique) if (!this.getTaskById(id)) throw new Error(t('Task not found.'));
    const now = formatIsoDateTime(this.now());
    const logged = [];
    for (const id of unique) {
      const task = this.getTaskById(id);
      if (testStatusClosed(task.statusId, this.state.settings.statuses)) continue;
      task.reminders = Number(task.reminders) + 1;
      task.lastReminderAt = now;
      task.updatedAt = now;
      this.addHistoryEntry(task, 'sollecito', t('Reminder #{0} logged', task.reminders));
      logged.push(task);
    }
    if (logged.length > 0) {
      updateAllScores(this.state, this.now());
      await this.saveTasks(); await this.saveHistory();
    }
    return logged;
  }

  /** Undoes the last reminder (misclick). */
  async undoReminder(id) {
    const task = this.getTaskById(id);
    if (!task) throw new Error(t('Task not found.'));
    if (Number(task.reminders) <= 0) return task;
    const rem = psSort(this.state.history.filter((x) => eqi(x.taskId, id) && eqi(x.type, 'sollecito')), (a, b) => compareValues(a.at, b.at));
    if (rem.length > 0) this.state.history.splice(this.state.history.indexOf(rem[rem.length - 1]), 1);
    task.reminders = Number(task.reminders) - 1;
    task.lastReminderAt = rem.length > 1 ? rem[rem.length - 2].at : null;
    task.updatedAt = formatIsoDateTime(this.now());
    this.addHistoryEntry(task, 'modificato', t('Last reminder undone'));
    updateAllScores(this.state, this.now());
    await this.saveTasks(); await this.saveHistory();
    return task;
  }

  // ------------------------------------------------------------------ Today's to-dos

  /** Invoke-TodayRoll: runs once per new day; returns true if a roll happened (and was saved). */
  async rollToday() {
    if (T.rollToday(this.state, this.now())) { await this.saveTasks(); return true; }
    return false;
  }

  getTodayItems(list = 'today') { return T.getTodayItems(this.state, list); }
  getEligibleTodos() { return T.getEligibleTodos(this.state); }

  async addTodayItem(text) {
    const tx = str(text).trim();
    if (tx === '') throw new Error(t('Type the to-do first.'));
    if (tx.length > T.TODO_MAX_LENGTH) throw new Error(t('A to-do cannot exceed {0} characters.', T.TODO_MAX_LENGTH));
    const item = { id: newId(), text: tx, taskId: '', todoId: '', done: false, archived: false, addedAt: formatIsoDateTime(this.now()), archivedAt: null };
    this.state.today.items.push(item);
    await this.saveTasks();
    return item;
  }

  /** Links task to-dos to Today (no copy). `pairs`: objects with taskId and todoId. Returns how many were added or restored. */
  async addTodayLinkedItems(pairs) {
    const now = formatIsoDateTime(this.now());
    let count = 0;
    for (const p of toArray(pairs)) {
      const task = this.getTaskById(str(p.taskId));
      if (!task) throw new Error(t('Task not found.'));
      if (testStatusClosed(task.statusId, this.state.settings.statuses)) throw new Error(t('The to-dos of a completed task cannot be added to Today.'));
      const todo = toArray(getProp(task, 'todos', null)).find((x) => x && eqi(x.id, str(p.todoId)));
      if (!todo) throw new Error(t('To-do not found.'));
      if (todo.done) throw new Error(t('A completed to-do cannot be added to Today.'));
      const existing = this.state.today.items.find((x) => eqi(x.taskId, task.id) && eqi(x.todoId, todo.id));
      if (existing) {
        if (!existing.archived) continue;
        existing.archived = false; existing.archivedAt = null; existing.addedAt = now;
      } else {
        this.state.today.items.push({ id: newId(), text: '', taskId: task.id, todoId: todo.id, done: false, archived: false, addedAt: now, archivedAt: null });
      }
      count++;
    }
    if (count > 0) await this.saveTasks();
    return count;
  }

  /** Checks / unchecks an item of Today. For a linked item the to-do of the task is changed (and logged in the history). */
  async setTodayItemDone(id, done) {
    const item = this.state.today.items.find((x) => eqi(x.id, id));
    if (!item) throw new Error(t('To-do not found.'));
    if (!item.taskId) { item.done = done; await this.saveTasks(); return; }
    const r = T.resolveTodayItem(this.state, item);
    if (!r) throw new Error(t('To-do not found.'));
    const todo = toArray(getProp(r.Task, 'todos', null)).find((x) => x && eqi(x.id, item.todoId));
    if (!!todo.done === done) return;
    todo.done = done;
    r.Task.updatedAt = formatIsoDateTime(this.now());
    this.addHistoryEntry(r.Task, 'modificato', done ? t('To-do completed: {0}', todo.text) : t('To-do reopened: {0}', todo.text));
    await this.saveTasks(); await this.saveHistory();
  }

  async moveTodayItem(id, targetId) {
    if (T.moveListItemById(this.state.today.items, id, targetId)) await this.saveTasks();
  }

  /** Renames an item of Today. For a linked item the to-do of the TASK is renamed (logged in the task history). */
  async setTodayItemText(id, text) {
    const tx = str(text).trim();
    if (tx === '') throw new Error(t('Type the to-do first.'));
    if (tx.length > T.TODO_MAX_LENGTH) throw new Error(t('A to-do cannot exceed {0} characters.', T.TODO_MAX_LENGTH));
    const item = this.state.today.items.find((x) => eqi(x.id, id));
    if (!item) throw new Error(t('To-do not found.'));
    if (!item.taskId) {
      if (!eqi(item.text, tx)) { item.text = tx; await this.saveTasks(); }
      return;
    }
    const r = T.resolveTodayItem(this.state, item);
    if (!r) throw new Error(t('To-do not found.'));
    const todo = toArray(getProp(r.Task, 'todos', null)).find((x) => x && eqi(x.id, item.todoId));
    if (eqi(todo.text, tx)) return;
    const old = str(todo.text);
    todo.text = tx;
    r.Task.updatedAt = formatIsoDateTime(this.now());
    this.addHistoryEntry(r.Task, 'modificato', t('To-do renamed: "{0}" -> "{1}"', old, tx));
    await this.saveTasks(); await this.saveHistory();
  }

  /** Deletes one item from Today or Archived (a linked to-do stays in its task). */
  async removeTodayItem(id) {
    const item = this.state.today.items.find((x) => eqi(x.id, id));
    if (!item) return;
    this.state.today.items.splice(this.state.today.items.indexOf(item), 1);
    await this.saveTasks();
  }

  /** Archived -> Today. Without ids every archived item is restored. Returns how many. */
  async restoreTodayItems(ids = null) {
    const now = formatIsoDateTime(this.now());
    let count = 0;
    for (const i of [...this.state.today.items]) {
      if (!i.archived || (ids !== null && !ids.some((x) => eqi(x, i.id)))) continue;
      i.archived = false; i.archivedAt = null; i.addedAt = now; count++;
    }
    if (count > 0) await this.saveTasks();
    return count;
  }

  /** Deletes archived items: the given ones, or all of them. Linked to-dos stay in their tasks. Returns how many. */
  async removeArchivedTodayItems(ids = null) {
    const drop = this.state.today.items.filter((x) => x.archived && (ids === null || ids.some((y) => eqi(y, x.id))));
    for (const i of drop) this.state.today.items.splice(this.state.today.items.indexOf(i), 1);
    if (drop.length > 0) await this.saveTasks();
    return drop.length;
  }

  // ------------------------------------------------------------------ Day change (clock)

  /** Test-DayRollover: recalculates the ranking after midnight and rolls the Today list. Returns what changed. */
  async checkDayRollover() {
    const out = { scores: false, today: false };
    if (dateOnly(this.now()).getTime() !== this.state.lastScoreDay.getTime()) {
      this.log('New day: recalculating ranking');
      await this.updateAllScoresAndSave();
      out.scores = true;
    }
    if (await this.rollToday()) {
      this.log("New day: today's to-dos rolled over");
      out.today = true;
    }
    out.folders = await this.purgeExpiredProjectFolders();
    return out;
  }

  // ------------------------------------------------------------------ Project folders (optional folder linked to a task)

  /** The store functions for project folders (a store without them, e.g. the browser preview, simply has no folders). */
  get _folders() { return typeof this.store.folderList === 'function' ? this.store : null; }

  /** Best effort: deletes the folders of tasks that were just deleted. A failure is logged, it never blocks the deletion. */
  async _removeFolders(tasks) {
    if (!this._folders) return;
    for (const task of tasks) {
      if (!task.folder) continue;
      try { await this.store.folderRemove(task.folder); } catch (e) { this.log(`Cannot delete the project folder "${task.folder}": ${e.message}`); }
    }
  }

  /** Creates the folder of a task (optional, at most one per task). Returns the task. */
  async createProjectFolder(id) {
    const task = this.getTaskById(id);
    if (!task) throw new Error(t('Task not found (it may have been deleted).'));
    if (task.folder) throw new Error(t('This task already has a project folder.'));
    if (testStatusClosed(task.statusId, this.state.settings.statuses)) throw new Error(t('A project folder cannot be created for a completed task.'));
    if (!this._folders) throw new Error(t('Project folders are only available in the desktop application.'));
    const name = await this.store.folderCreate(buildFolderName(task.code, task.title));
    task.folder = name;
    task.updatedAt = formatIsoDateTime(this.now());
    this.addHistoryEntry(task, 'modificato', t('Project folder created: {0}', name));
    await this.saveTasks(); await this.saveHistory();
    return task;
  }

  /** Deletes the folder of a task (and its content) and removes the link. Returns the task. */
  async deleteProjectFolder(id) {
    const task = this.getTaskById(id);
    if (!task) throw new Error(t('Task not found (it may have been deleted).'));
    if (!task.folder) return task;
    if (this._folders) {
      try { await this.store.folderRemove(task.folder); } catch (e) {
        if (e && e.code === 'folderBusy') throw new Error(t('The project folder could not be deleted because it or some of its files are in use. Close the file manager window or the programs using it, then try again.'));
        throw e;
      }
    }
    const name = task.folder;
    task.folder = '';
    task.updatedAt = formatIsoDateTime(this.now());
    this.addHistoryEntry(task, 'modificato', t('Project folder deleted: {0}', name));
    await this.saveTasks(); await this.saveHistory();
    return task;
  }

  /** Opens the folder in the file manager. If it has disappeared the link is removed and an error says so. */
  async openProjectFolder(id) {
    const task = this.getTaskById(id);
    if (!task || !task.folder) throw new Error(t('This task has no project folder.'));
    try { await this.store.folderOpen(task.folder); } catch (e) {
      await this.syncProjectFolders();
      if (!this.getTaskById(id).folder) throw new Error(t('The project folder no longer exists: the link was removed.'));
      throw e;
    }
  }

  /** A folder deleted outside NEXORA must not be shown any more: removes the links to folders that do not exist. Returns how many. */
  async syncProjectFolders() {
    if (!this._folders) return 0;
    let existing = null;
    try { existing = await this.store.folderList(); } catch { existing = null; }
    if (!Array.isArray(existing)) return 0; // the list could not be read: conclude nothing
    const have = new Set(existing);
    let n = 0;
    for (const task of this.state.tasks) {
      if (!task.folder || have.has(task.folder)) continue;
      this.addHistoryEntry(task, 'modificato', t('Project folder not found, link removed: {0}', task.folder));
      task.folder = ''; n++;
    }
    if (n > 0) { await this.saveTasks(); await this.saveHistory(); }
    return n;
  }

  /** Retention: deletes the folders of tasks completed more than "retention period" days ago. Returns how many were deleted. */
  async purgeExpiredProjectFolders() {
    if (!this._folders) return 0;
    const expired = expiredFolderTasks(this.state.tasks, this.state.settings.projectFolderRetentionDays, this.now());
    if (expired.length === 0) return 0;
    let n = 0;
    for (const task of expired) {
      const name = task.folder;
      try { await this.store.folderRemove(name); } catch (e) { this.log(`Cannot delete the project folder "${name}": ${e.message}`); continue; }
      task.folder = '';
      this.addHistoryEntry(task, 'modificato', t('Project folder deleted after the retention period: {0}', name));
      n++;
    }
    if (n > 0) { await this.saveTasks(); await this.saveHistory(); this.log(`Retention: ${n} project folder(s) deleted`); }
    return n;
  }

  /** Startup / data folder change: forget the links to missing folders, then apply the retention period. */
  async maintainProjectFolders() {
    try {
      await this.syncProjectFolders(); await this.purgeExpiredProjectFolders();
      if (this._folders && typeof this.store.folderPruneEmpty === 'function') await this.store.folderPruneEmpty(this.state.tasks.map((x) => x.folder).filter(Boolean));
    } catch (e) { this.log('Project folder maintenance failed: ' + e.message); }
  }

  /** Retention period in days (>= 1) or null for "no limit"; applied immediately. */
  async setProjectFolderRetention(days) {
    if (days !== null && !(Number.isInteger(days) && days >= MIN_RETENTION_DAYS && repairRetentionDays(days) === days)) throw new Error(t('The retention period must be a whole number of days, 1 or more.'));
    this.state.settings.projectFolderRetentionDays = days;
    await this.saveSettings();
    await this.purgeExpiredProjectFolders();
  }

  // ------------------------------------------------------------------ Snapshots (rules on top of the store)

  async newSnapshot(reason = 'auto', destinationFile = undefined) {
    return this.store.createSnapshot(reason, destinationFile);
  }

  async getSnapshots() {
    const list = await this.store.listSnapshots();
    return psSort(list.map((x) => ({ ...x, date: parseDateValue(x.date) || new Date(x.date) })), (a, b) => compareValues(b.date.getTime(), a.date.getTime())); // Sort-Object LastWriteTime -Descending
  }

  /** Manual backups are never deleted automatically. */
  async removeOldSnapshots(keep = 30) {
    const auto = (await this.getSnapshots()).filter((x) => x.reason !== 'manual');
    if (auto.length > keep) {
      for (const s of auto.slice(keep)) {
        try { await this.store.deleteSnapshot(s.path); } catch { this.log('Cannot delete ' + s.path); }
      }
    }
  }

  async invokeDailySnapshot(keep = 30) {
    const today = dateOnly(this.now()).getTime();
    const has = (await this.getSnapshots()).filter((x) => x.reason === 'auto' && dateOnly(x.date).getTime() === today);
    if (has.length === 0) { await this.newSnapshot('auto'); await this.removeOldSnapshots(keep); }
  }

  /** If the app was updated since the last launch, a data snapshot is created first ('pre-upgrade'), then the new version is registered. */
  async invokeVersionCheck(currentVersion) {
    const prev = str(this.state.settings.lastRunVersion);
    if (!eqi(prev, currentVersion)) {
      if (prev !== '') {
        try { await this.newSnapshot('pre-upgrade'); } catch (e) { this.log('Pre-upgrade snapshot failed: ' + e.message); }
        this.log(`Application updated: ${prev} -> ${currentVersion}`);
      }
      this.state.settings.lastRunVersion = currentVersion;
      await this.saveSettings();
    }
  }

  // ------------------------------------------------------------------ Backups: restore / import

  async restoreBackup(pathOrId) {
    await this.store.restoreArchive(pathOrId); // creates the 'pre-import' snapshot first
    return this.reload();
  }

  // ------------------------------------------------------------------ Data folder switch

  /**
   * Switch-AppDataDirectory. mode: 'Overwrite' | 'Keep' | 'Merge'. Returns false when the folder is the current one.
   * The store performs the file-level steps; the merge itself is computed here (pure, see merge.js).
   */
  async switchDataDirectory(path, mode = 'Overwrite') {
    const begin = await this.store.beginSwitch(path); // validates, takes the lock of the new folder; { same, target, hasData, current }
    if (begin.same) return false;
    try {
      let merged = null;
      let foldersToCopy = [];
      if (mode === 'Overwrite') foldersToCopy = this.state.tasks.map((x) => x.folder).filter(Boolean);
      if (mode === 'Merge') {
        const raw = await this.store.readFolderJson(begin.target);
        // the folders of the current tasks move to the destination, except the names the destination already uses for its own tasks
        const owned = new Set(toArray(getProp(raw.tasks, 'tasks', [])).map((r) => lc(str(getProp(r, 'folder', '')))).filter(Boolean));
        foldersToCopy = this.state.tasks.map((x) => x.folder).filter((f) => f && !owned.has(lc(f)));
        merged = mergeAppData(raw, this.state, this.now());
      }
      if (mode === 'Overwrite' || mode === 'Merge') {
        await this.saveTasks(); await this.saveSettings(); await this.saveHistory();
        await this.store.createSnapshot('pre-location-change');
        if (begin.hasData) await this.store.backupExistingFolder(begin.target);
      }
      await this.store.activateSwitch(); // storage now points to the new folder
      if (mode === 'Overwrite') {
        await this.saveTasks(); await this.saveSettings(); await this.saveHistory();
        await this.store.copyBackups(begin.current, begin.target);
        if (foldersToCopy.length > 0 && this._folders) await this.store.copyProjectFolders(begin.current, begin.target, foldersToCopy);
      } else if (mode === 'Merge') {
        this.state = merged;
        await this.saveTasks(); await this.saveSettings(); await this.saveHistory();
        await this.store.copyBackups(begin.current, begin.target);
        if (foldersToCopy.length > 0 && this._folders) await this.store.copyProjectFolders(begin.current, begin.target, foldersToCopy);
      }
      await this.reload();
      await this.store.commitSwitch(); // remembers the folder and releases the old lock
      await this.maintainProjectFolders();
      return true;
    } catch (e) {
      const failure = e;
      try { await this.store.rollbackSwitch(); await this.reload(); } catch (e2) {
        throw new Error(t('Changing the data folder failed and the previous folder could not be restored: {0}', e2.message));
      }
      throw failure;
    }
  }
}

export function getBackupReasonLabel(reason) {
  switch (reason) {
    case 'auto': return t('Automatic (daily)');
    case 'manual': return t('Manual');
    case 'pre-delete': return t('Before deleting a task');
    case 'pre-upgrade': return t('Before an update');
    case 'pre-import': return t('Before an import');
    case 'pre-deletestatus': return t('Before deleting a status');
    case 'pre-deletepriority': return t('Before deleting a priority level');
    default: return reason;
  }
}

export { setLanguage, getLanguage, testTaskUrgent, testTaskOverdue, psBool, tryParseInt, lc, roundEven, DATE_FORMATS };
