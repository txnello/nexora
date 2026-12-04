// shell.js - the main window: sidebar / drawer, header, dashboard cards, filters, actions, task table (cards on small screens),
// row menu, toast, keyboard shortcuts. Business rules live in renderer/core (queries.js decides what to show; this file draws it).
import { t, getLanguage } from '../core/i18n.js';
import { getVisibleRows, sortRows, defaultSortDescriptors, viewTitle, viewSubtitle, tableMessages, actionState, bulkResultText } from '../core/queries.js';
import { syncTodayItems } from '../core/tasks.js';
import { eqi, psSort, compareValues } from '../core/utils.js';
import { h, icon, clear } from './dom.js';
import { ctx } from './ctx.js';
import { showMessage, showAbout, donateButton, guarded, showUiError } from './common.js';
import { showTaskDialog } from './taskdialog.js';
import { buildSettingsView, loadSettingsView } from './settings.js';
import { buildTodayView, refreshToday, resetTodayMode } from './today.js';

const PAGE = 150; // rows drawn per page (the list is paginated, not virtualized: 2000 tasks stay light)

export const ui = {
  view: 'dashboard', quick: '', manualSort: null, selectedId: null, checked: new Set(), shown: PAGE, rows: [],
  els: {}, toastTimer: null, clockTimer: null, drawer: false,
};

const NAV = [
  ['dashboard', 'Dashboard', 'dashboard'], ['today', "Today's to-dos", 'today'], ['all', 'All tasks', 'all'], ['mine', 'My tasks', 'mine'],
  ['byref', 'By owner', 'byref'], ['byclient', 'By client', 'byclient'], ['byproject', 'By project', 'byproject'], ['done', 'Completed', 'done'], ['settings', 'Settings', 'settings'],
];

const COLS = [
  { id: 'bulk' }, { id: 'code', label: 'CODE', sort: 'Code' }, { id: 'title', label: 'TITLE', sort: 'Title' }, { id: 'client', label: 'CLIENT', sort: 'Client' },
  { id: 'project', label: 'PROJECT', sort: 'Project' }, { id: 'referent', label: 'OWNER', sort: 'Referent' }, { id: 'status', label: 'STATUS', sort: 'StatusOrder' },
  { id: 'priority', label: 'PRIORITY', sort: 'PriorityValue' }, { id: 'due', label: 'DUE DATE', sort: 'DueSort' }, { id: 'todo', label: 'TO-DO', sort: 'TodoSort' },
  { id: 'reminders', label: 'REMINDERS', sort: 'Reminders' }, { id: 'score', label: 'SCORE', sort: 'ScoreValue' }, { id: 'completed', label: 'COMPLETED ON', sort: 'CompletedSort' },
  { id: 'link' },
];

const isTableView = (v) => v !== 'settings' && v !== 'today';
const dialogOpen = () => !!document.querySelector('dialog[open]');

// ------------------------------------------------------------------ Toast

export function showToast(text, isError = false) {
  const e = ui.els;
  if (!e.toast) return;
  e.toastText.textContent = text;
  clear(e.toastIcon).append(icon(isError ? 'error' : 'check', 18));
  e.toast.classList.toggle('error', isError);
  e.toast.hidden = false;
  e.toast.classList.add('show');
  clearTimeout(ui.toastTimer);
  ui.toastTimer = setTimeout(() => { e.toast.hidden = true; e.toast.classList.remove('show'); }, 3400);
}

// ------------------------------------------------------------------ Build

export function buildShell(root) {
  const app = ctx.app;
  const e = ui.els = {};
  clear(root);

  // ---- sidebar
  const navButtons = NAV.map(([id, label, ic]) => {
    const b = h('button', { class: 'nav-item', type: 'button', dataset: { view: id }, attrs: { title: t(label), 'aria-label': t(label) }, on: { click: () => { closeDrawer(); setView(id); } } },
      icon(ic, 20), h('span', { class: 'nav-label', text: t(label) }));
    e['nav_' + id] = b;
    return b;
  });
  e.themeLabel = h('span', { class: 'nav-label' });
  e.themeIcon = h('span', { class: 'theme-icon' });
  e.themeBtn = h('button', { class: 'nav-item ghost', type: 'button', attrs: { title: t('Switch theme (light/dark)'), 'aria-label': t('Switch theme (light/dark)') }, on: { click: () => guarded(toggleTheme) } }, e.themeIcon, e.themeLabel);
  const aboutBtn = h('button', { class: 'nav-item ghost', type: 'button', attrs: { title: t('About NEXORA'), 'aria-label': t('About NEXORA') }, on: { click: () => { closeDrawer(); showAbout(); } } }, icon('info', 20), h('span', { class: 'nav-label', text: t('About NEXORA') }));
  const sidebar = h('aside', { class: 'sidebar', id: 'sidebar', attrs: { 'aria-label': 'NEXORA' } },
    h('div', { class: 'brand' }, h('img', { class: 'brand-logo', src: 'assets/branding/nexora-symbol.png', alt: '' }), h('span', { class: 'brand-name', text: 'NEXORA' }),
      h('button', { class: 'btn-ghost icon-btn drawer-close', type: 'button', attrs: { 'aria-label': t('Close') , title: t('Close') }, on: { click: closeDrawer } }, icon('x', 20))),
    h('nav', { class: 'nav', attrs: { 'aria-label': t('Dashboard') } }, navButtons.slice(0, 8), h('hr', { class: 'nav-sep' }), navButtons[8]),
    h('div', { class: 'sidebar-bottom' }, donateButton(), aboutBtn, e.themeBtn));
  e.scrim = h('div', { class: 'scrim', on: { click: closeDrawer } });

  // ---- header
  e.title = h('h1', { class: 'page-title', text: 'Dashboard' });
  e.subtitle = h('p', { class: 'muted page-sub' });
  e.menuBtn = h('button', { class: 'btn-ghost icon-btn menu-btn', type: 'button', attrs: { 'aria-label': t('Menu'), title: t('Menu'), 'aria-controls': 'sidebar', 'aria-expanded': 'false' }, on: { click: openDrawer } }, icon('menu', 22));
  e.newBtn = h('button', { class: 'btn btn-primary new-btn', type: 'button', attrs: { title: t('New task (Ctrl+N)') }, on: { click: () => guarded(newTask) } }, icon('plus', 18), h('span', { text: t('New task') }));
  const header = h('header', { class: 'page-head' }, e.menuBtn, h('div', { class: 'page-titles' }, e.title, e.subtitle), e.newBtn);

  // ---- stats
  const card = (id, label, tip, ic, color, onClick) => {
    const num = h('div', { class: 'stat-num', text: '0' });
    const b = h('button', { class: 'stat', type: 'button', attrs: { title: tip }, on: { click: onClick } }, h('div', { class: 'stat-top' }, h('span', { class: 'muted', text: label }), h('span', { class: 'stat-icon ' + color }, icon(ic, 18))), num);
    e['card_' + id] = b; e['num_' + id] = num;
    return b;
  };
  e.stats = h('div', { class: 'stats' },
    card('open', t('Open tasks'), t('Show all open tasks'), 'all', 'accent', () => { ui.quick = ''; ui.shown = PAGE; refreshTasks(); }),
    card('urgent', t('Urgent'), t('Show urgent tasks only'), 'alert', 'warn', () => { ui.quick = ui.quick === 'urgent' ? '' : 'urgent'; ui.shown = PAGE; refreshTasks(); }),
    card('overdue', t('Overdue'), t('Show overdue tasks only'), 'error', 'danger', () => { ui.quick = ui.quick === 'overdue' ? '' : 'overdue'; ui.shown = PAGE; refreshTasks(); }),
    card('done', t('Completed'), t('Go to completed tasks'), 'done', 'ok', () => setView('done')));

  // ---- filters
  e.search = h('input', { type: 'search', class: 'search-input', id: 'search', autocomplete: 'off', placeholder: t('Search code, title, client, project, owner…'), attrs: { title: t('Search by code, title, client, project or owner (Ctrl+F)'), 'aria-label': t('Search by code, title, client, project or owner (Ctrl+F)') } });
  const mkSel = (id, tip) => { const s = h('select', { class: 'filter-select', id, attrs: { title: tip, 'aria-label': tip } }); e[id] = s; return s; };
  e.clearBtn = h('button', { class: 'btn btn-ghost', type: 'button', attrs: { title: t('Clear all filters') }, on: { click: clearFilters } }, icon('x', 16), h('span', { text: t('Clear') }));
  e.filters = h('div', { class: 'filters' }, h('div', { class: 'search-box' }, icon('search', 16), e.search),
    mkSel('fStatus', t('Filter by status')), mkSel('fPriority', t('Filter by priority')), mkSel('fClient', t('Filter by client')), mkSel('fProject', t('Filter by project')), mkSel('fReferent', t('Filter by owner')), e.clearBtn);
  e.search.addEventListener('input', () => { ui.shown = PAGE; refreshTasks(); });
  for (const id of ['fStatus', 'fPriority', 'fClient', 'fProject', 'fReferent']) e[id].addEventListener('change', () => { if (!ui.updating) { ui.shown = PAGE; refreshTasks(); } });

  // ---- actions
  const act = (id, ic, label, tip, fn, danger = false) => {
    const b = h('button', { class: 'btn action', type: 'button', attrs: { title: tip }, on: { click: () => guarded(fn) } }, h('span', { class: danger ? 'danger-text' : '' }, icon(ic, 16)), h('span', { text: label }));
    e['act_' + id] = b; return b;
  };
  e.actions = h('div', { class: 'actions' },
    act('edit', 'edit', t('Open'), t('Open / edit the selected task (Enter)'), () => editTask(selectedId())),
    act('reminder', 'bell', t('Reminder'), t('Log a reminder on the selected task'), () => reminder(selectedId())),
    act('complete', 'check', t('Complete'), t('Mark the selected task as completed'), () => completeTask(selectedId())),
    act('duplicate', 'copy', t('Duplicate'), t('Duplicate the selected task'), () => duplicateTask(selectedId())),
    act('delete', 'trash', t('Delete'), t('Delete the selected task (Del)'), () => deleteTask(selectedId()), true));

  // ---- table
  e.info = h('div', { class: 'info-bar', hidden: true });
  e.thead = h('tr');
  e.tbody = h('tbody');
  e.table = h('table', { class: 'tasks', role: 'grid', attrs: { 'aria-label': t('All tasks') } }, h('thead', {}, e.thead), e.tbody);
  e.scroll = h('div', { class: 'table-scroll' }, e.table);
  e.empty = h('div', { class: 'empty', hidden: true });
  e.emptyTitle = h('div', { class: 'empty-title' });
  e.emptyText = h('p', { class: 'muted empty-text' });
  e.emptyNew = h('button', { class: 'btn btn-primary', type: 'button', text: t('Create your first task'), on: { click: () => guarded(newTask) } });
  e.empty.append(h('span', { class: 'empty-icon' }, icon('inbox', 40)), e.emptyTitle, e.emptyText, e.emptyNew);
  e.tableCard = h('div', { class: 'card table-card' }, e.info, e.scroll, e.empty);
  e.tbody.addEventListener('keydown', onTableKey);

  e.todayView = buildTodayView();
  e.settingsView = h('section', { class: 'view view-settings', id: 'view-settings', hidden: true }, buildSettingsView());
  e.taskView = h('section', { class: 'view view-tasks', id: 'view-tasks' }, e.stats, e.filters, e.actions, e.tableCard);
  e.toastIcon = h('span', { class: 'toast-icon' });
  e.toastText = h('span', { class: 'toast-text' });
  e.toast = h('div', { class: 'toast', hidden: true, attrs: { role: 'status', 'aria-live': 'polite' } }, e.toastIcon, e.toastText);
  e.content = h('main', { class: 'content', id: 'content' }, header, e.taskView, e.todayView, e.settingsView);
  e.app = h('div', { class: 'app', id: 'app' }, sidebar, e.scrim, e.content, e.toast);
  root.append(e.app);
  updateThemeButton();
  buildHead();
}

function buildHead() {
  const e = ui.els; clear(e.thead);
  for (const c of COLS) {
    const th = h('th', { class: 'c-' + c.id, scope: 'col' });
    if (c.sort) {
      const b = h('button', { class: 'th-btn', type: 'button', attrs: { 'aria-label': t(c.label) }, on: { click: () => sortBy(c) } }, h('span', { text: t(c.label) }), h('span', { class: 'sort-ind', attrs: { 'aria-hidden': 'true' } }));
      th.append(b); th.dataset.sort = c.sort;
    }
    e.thead.append(th);
  }
}

// ------------------------------------------------------------------ Theme / drawer

export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme === 'light' ? 'light' : 'dark';
}
export function updateThemeButton() {
  const e = ui.els; if (!e.themeLabel) return;
  const dark = ctx.app.state.settings.theme === 'dark';
  e.themeLabel.textContent = dark ? t('Light theme') : t('Dark theme');
  clear(e.themeIcon).append(icon(dark ? 'sun' : 'moon', 20));
}
async function toggleTheme() {
  const s = ctx.app.state.settings;
  s.theme = s.theme === 'dark' ? 'light' : 'dark';
  await ctx.app.saveSettings();
  applyTheme(s.theme); updateThemeButton();
  await ctx.applySystemPreferences({ withLogin: false });
  if (ui.view === 'settings') loadSettingsView();
}
function openDrawer() { ui.drawer = true; ui.els.app.classList.add('drawer-open'); ui.els.menuBtn.setAttribute('aria-expanded', 'true'); const first = ui.els.app.querySelector('.nav-item'); first && first.focus(); }
function closeDrawer() { if (!ui.drawer) return; ui.drawer = false; ui.els.app.classList.remove('drawer-open'); ui.els.menuBtn.setAttribute('aria-expanded', 'false'); }

// ------------------------------------------------------------------ Views

export function setView(name) {
  const e = ui.els;
  ui.view = name; ui.quick = ''; ui.manualSort = null; ui.selectedId = null; ui.checked.clear(); ui.shown = PAGE;
  e.app.dataset.view = name;
  for (const [id] of NAV) { const b = e['nav_' + id]; const on = id === name; b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  const table = isTableView(name);
  e.taskView.hidden = !table; e.todayView.hidden = name !== 'today'; e.settingsView.hidden = name !== 'settings';
  e.stats.hidden = name !== 'dashboard';
  e.newBtn.hidden = !table;
  e.title.textContent = viewTitle(name);
  ui.updating = true;
  for (const id of ['fStatus', 'fPriority', 'fClient', 'fProject', 'fReferent']) e[id].selectedIndex = 0;
  e.search.value = '';
  ui.updating = false;
  if (name === 'settings') { e.subtitle.textContent = t('Customize statuses, priorities, calculation engine and backups'); loadSettingsView(); }
  else if (name === 'today') { resetTodayMode(); guarded(async () => { await ctx.app.rollToday(); refreshToday(); }); }
  else refreshTasks();
  e.content.scrollTop = 0;
}

export function setHeader(title, subtitle) { ui.els.title.textContent = title; ui.els.subtitle.textContent = subtitle; }

// ------------------------------------------------------------------ Filters

function filterValue(sel) { const v = sel.value; return v === '' ? null : v; }
const getFilters = () => ({ status: filterValue(ui.els.fStatus), priority: filterValue(ui.els.fPriority), client: filterValue(ui.els.fClient), project: filterValue(ui.els.fProject), referent: filterValue(ui.els.fReferent) });

export function updateFilterCombos() {
  const app = ctx.app; const s = app.state.settings; const e = ui.els;
  ui.updating = true;
  try {
    const sets = [
      [e.fStatus, t('All statuses'), s.statuses.map((x) => [x.id, x.name])],
      [e.fPriority, t('All priorities'), psSort(s.priorities, (a, b) => compareValues(-Number(a.value), -Number(b.value))).map((x) => [x.id, x.name])],
      [e.fClient, t('All clients'), app.getClients().map((x) => [x, x])],
      [e.fProject, t('All projects'), app.getProjects().map((x) => [x, x])],
      [e.fReferent, t('All owners'), app.getReferents().map((x) => [x, x])],
    ];
    for (const [sel, all, items] of sets) {
      const prev = sel.value;
      clear(sel);
      sel.append(h('option', { value: '', text: all }));
      let found = false;
      for (const [v, n] of items) { if (v === prev) found = true; sel.append(h('option', { value: v, text: n, selected: v === prev })); }
      if (!found) sel.selectedIndex = 0;
    }
  } finally { ui.updating = false; }
}
ctx.refreshFilters = updateFilterCombos;

function clearFilters() {
  const e = ui.els;
  ui.updating = true;
  e.search.value = '';
  for (const id of ['fStatus', 'fPriority', 'fClient', 'fProject', 'fReferent']) e[id].selectedIndex = 0;
  ui.updating = false;
  ui.quick = ''; ui.manualSort = null; ui.shown = PAGE;
  refreshTasks();
}

// ------------------------------------------------------------------ Task table

function sortBy(col) {
  const cur = ui.manualSort && ui.manualSort[0] && ui.manualSort[0].p === col.sort ? ui.manualSort[0].d : null;
  ui.manualSort = [{ p: col.sort, d: cur === 'asc' ? 'desc' : 'asc' }];
  refreshTasks();
}

export function refreshAll() { updateFilterCombos(); refreshTasks(); }

export function refreshTasks() {
  if (!ui.els.tbody || !isTableView(ui.view)) return;
  const app = ctx.app; const e = ui.els; const state = app.state;
  const stats = app.getDashboardStats();
  e.num_open.textContent = String(stats.Open); e.num_urgent.textContent = String(stats.Urgent);
  e.num_overdue.textContent = String(stats.Overdue); e.num_done.textContent = String(stats.Completed);
  e.card_open.classList.toggle('active', ui.quick === ''); e.card_urgent.classList.toggle('active', ui.quick === 'urgent'); e.card_overdue.classList.toggle('active', ui.quick === 'overdue');

  const filters = getFilters();
  const query = e.search.value;
  let rows = getVisibleRows(state, { view: ui.view, quick: ui.quick, query, filters, now: app.now() });
  rows = sortRows(rows, { view: ui.view, manual: ui.manualSort });
  ui.rows = rows;
  const rowIds = new Set(rows.map((r) => r.Id));
  for (const id of [...ui.checked]) if (!rowIds.has(id)) ui.checked.delete(id);
  if (ui.selectedId && !rowIds.has(ui.selectedId)) ui.selectedId = null;

  const n = rows.length;
  e.subtitle.textContent = viewSubtitle(ui.view, ui.quick, n, state.settings);
  const msg = tableMessages(state, { view: ui.view, quick: ui.quick, query, filters, count: n });
  e.info.hidden = !msg.info; e.info.textContent = msg.info || '';
  e.empty.hidden = !msg.empty; e.table.hidden = !!msg.empty;
  if (msg.empty) { e.emptyTitle.textContent = msg.empty.title; e.emptyText.textContent = msg.empty.text; e.emptyText.hidden = !msg.empty.text; e.emptyNew.hidden = !msg.empty.showNew; }

  // header sort indicators
  const desc = ui.manualSort && ui.manualSort.length ? ui.manualSort : defaultSortDescriptors(ui.view);
  for (const th of e.thead.children) {
    const m = desc.find((d) => d.p === th.dataset.sort);
    if (m) th.setAttribute('aria-sort', m.d === 'asc' ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort');
  }
  drawRows();
  updateActionButtons();
}

function groupIcon() { return ui.view === 'byclient' ? 'byclient' : ui.view === 'byproject' ? 'byproject' : 'mine'; }

function drawRows() {
  const e = ui.els;
  clear(e.tbody);
  const grouped = ui.view === 'byref' || ui.view === 'byproject' || ui.view === 'byclient';
  const visible = ui.rows.slice(0, ui.shown);
  const counts = new Map();
  if (grouped) for (const r of ui.rows) counts.set(r.Group, (counts.get(r.Group) || 0) + 1);
  let lastGroup = null;
  const frag = document.createDocumentFragment();
  for (const r of visible) {
    if (grouped && r.Group !== lastGroup) {
      lastGroup = r.Group;
      frag.append(h('tr', { class: 'group-row' }, h('td', { colSpan: COLS.length }, h('span', { class: 'group-icon' }, icon(groupIcon(), 16)), h('span', { class: 'group-name', text: r.Group }), h('span', { class: 'muted', text: ` · ${counts.get(r.Group)}` }))));
    }
    frag.append(buildRow(r));
  }
  if (ui.rows.length > ui.shown) {
    const more = ui.rows.length - ui.shown;
    frag.append(h('tr', { class: 'more-row' }, h('td', { colSpan: COLS.length }, h('button', { class: 'btn', type: 'button', text: t('Show more ({0} remaining)', more), on: { click: () => { ui.shown += PAGE * 2; drawRows(); } } }))));
  }
  e.tbody.append(frag);
  applySelection();
}

const pill = (name, color, bg, withDot) => h('span', { class: 'pill', vars: { '--c': color, '--bg': bg } }, withDot ? h('span', { class: 'dot' }) : null, h('span', { class: 'pill-text', text: name }));

function buildRow(r) {
  const td = (id, ...kids) => h('td', { class: 'c-' + id, dataset: { label: colLabel(id) } }, kids);
  const check = h('input', { type: 'checkbox', checked: ui.checked.has(r.Id), attrs: { 'aria-label': t('Select task for bulk actions'), title: t('Select task for bulk actions') } });
  check.addEventListener('click', (ev) => ev.stopPropagation());
  // the tick IS the selection: the box adds / removes the row from the group, the row highlight and the action buttons follow it
  check.addEventListener('change', () => {
    if (check.checked) ui.checked.add(r.Id); else ui.checked.delete(r.Id);
    ui.selectedId = r.Id; applySelection(); updateActionButtons();
  });
  const linkBtn = r.Link ? h('button', { class: 'btn-ghost icon-btn', type: 'button', attrs: { title: t('Open link in browser'), 'aria-label': t('Open link in browser') }, on: { click: (ev) => { ev.stopPropagation(); guarded(() => openTaskLink(r.Link)); } } }, icon('link', 16)) : null;
  const more = h('button', { class: 'btn-ghost icon-btn row-more', type: 'button', attrs: { title: t('More actions'), 'aria-label': t('More actions'), 'aria-haspopup': 'menu' }, on: { click: (ev) => { ev.stopPropagation(); selectForMenu(r.Id); showRowMenu(more); } } }, icon('more', 18));
  const tr = h('tr', { class: 'row state-' + r.RowState, dataset: { id: r.Id }, tabIndex: -1, attrs: { 'aria-selected': 'false' } },
    td('bulk', check),
    td('code', h('span', { class: 'code', text: r.Code })),
    td('title', h('div', { class: 'title-main', text: r.Title, attrs: r.Description ? { title: r.Description } : {} }), r.Snippet ? h('div', { class: 'muted snippet', text: r.Snippet }) : null),
    td('client', h('span', { class: 'cell-text', text: r.Client })),
    td('project', h('span', { class: 'cell-text', text: r.Project })),
    td('referent', h('span', { class: 'cell-text', text: r.Referent })),
    td('status', pill(r.StatusName, r.StatusColor, r.StatusBg, true)),
    td('priority', pill(r.PriorityName, r.PriorityColor, r.PriorityBg, false)),
    td('due', h('div', { class: 'due' + (r.IsOverdue ? ' overdue' : '') }, h('div', { text: r.DueText }), r.DueHint ? h('div', { class: 'due-hint', text: r.DueHint }) : null)),
    td('todo', h('span', { class: 'muted', text: r.TodoText, attrs: r.TodoTip ? { title: r.TodoTip } : {} })),
    td('reminders', h('span', { class: 'muted', text: r.ReminderText, attrs: { title: r.ReminderTip } })),
    td('score', h('div', { class: 'score' }, h('div', { class: 'score-num', text: r.ScoreText, vars: { '--c': r.ScoreColor } }), h('div', { class: 'bar', vars: { '--c': r.ScoreColor, '--w': Math.max(0, Math.min(100, r.ScoreBar)) + '%' } }, h('span')))),
    td('completed', h('span', { text: r.CompletedText })),
    td('link', linkBtn, more));
  // the whole bulk cell is the hit area of the checkbox (bigger touch target)
  tr.querySelector('td.c-bulk').addEventListener('click', (ev) => { if (ev.target === check) return; ev.stopPropagation(); check.click(); });
  tr.addEventListener('click', () => selectRow(r.Id));
  tr.addEventListener('dblclick', (ev) => { if (!(ev.target instanceof HTMLInputElement) && !ev.target.closest('button')) guarded(() => editTask(r.Id)); });
  tr.addEventListener('contextmenu', (ev) => { ev.preventDefault(); selectForMenu(r.Id); showRowMenu(null, ev.clientX, ev.clientY); });
  return tr;
}
const colLabel = (id) => { const c = COLS.find((x) => x.id === id); return c && c.label ? t(c.label) : ''; };

/** Clicking a row selects it alone: it is ticked and every other tick is removed. Several rows can only be ticked with the boxes. */
function selectRow(id, focus = false) {
  ui.checked.clear(); ui.checked.add(id);
  ui.selectedId = id; applySelection(); updateActionButtons();
  if (focus) { const tr = rowEl(id); tr && tr.focus(); }
}
/** Right-click / "more" on a row of a ticked group keeps the group; on any other row it selects that row alone. */
function selectForMenu(id) { if (!(ui.checked.has(id) && ui.checked.size >= 2)) selectRow(id); else { ui.selectedId = id; applySelection(); } }
const rowEl = (id) => ui.els.tbody.querySelector(`tr.row[data-id="${CSS.escape(id)}"]`);
function applySelection() {
  let firstRow = null;
  for (const tr of ui.els.tbody.querySelectorAll('tr.row')) {
    const on = ui.checked.has(tr.dataset.id);
    tr.classList.toggle('selected', on); tr.setAttribute('aria-selected', on ? 'true' : 'false');
    const box = tr.querySelector('input[type=checkbox]'); if (box && box.checked !== on) box.checked = on;
    if (!firstRow) firstRow = tr;
    tr.tabIndex = tr.dataset.id === ui.selectedId ? 0 : -1;
  }
  if (!ui.selectedId && firstRow) firstRow.tabIndex = 0;
}
function onTableKey(ev) {
  if (ev.target instanceof HTMLInputElement || ev.target.closest('button')) return;
  const tr = ev.target.closest('tr.row'); if (!tr) return;
  const id = tr.dataset.id;
  if (ev.key === 'Delete') { ev.preventDefault(); guarded(() => deleteTask(selectedId())); }
  else if (ev.key === 'Enter') { ev.preventDefault(); guarded(() => editTask(selectedId())); }
  else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    ev.preventDefault();
    const rows = [...ui.els.tbody.querySelectorAll('tr.row')]; const i = rows.indexOf(tr);
    const next = rows[ev.key === 'ArrowDown' ? i + 1 : i - 1];
    if (next) selectRow(next.dataset.id, true);
  } else if (ev.key === ' ') { ev.preventDefault(); selectRow(id); }
}

const checkedRows = () => ui.rows.filter((r) => ui.checked.has(r.Id));
// the actions work only on the ticked rows: exactly one tick = "the selected row"
const selectedRow = () => { const c = checkedRows(); return c.length === 1 ? c[0] : null; };
const selectedId = () => { const r = selectedRow(); return r ? r.Id : null; };
const checkedIds = () => checkedRows().map((r) => r.Id);
const multiple = () => ui.checked.size >= 2 && checkedRows().length >= 2;

function updateActionButtons() {
  const e = ui.els; const a = actionState(selectedRow(), checkedRows());
  const set = (b, on, tip) => { b.disabled = !on; if (tip) b.title = tip; };
  set(e.act_edit, a.edit); set(e.act_reminder, a.reminder, a.reminderTip); set(e.act_complete, a.complete, a.completeTip);
  set(e.act_duplicate, a.duplicate, a.duplicateTip); set(e.act_delete, a.delete, a.deleteTip);
}

// ------------------------------------------------------------------ Row menu (right-click on desktop, "more" button on touch screens)

let menuEl = null;
function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; document.removeEventListener('pointerdown', menuOutside, true); document.removeEventListener('keydown', menuKey, true); } }
function menuOutside(ev) { if (menuEl && !menuEl.contains(ev.target)) closeMenu(); }
function menuKey(ev) {
  if (!menuEl) return;
  if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); const f = lastFocus; closeMenu(); f && f.focus(); return; }
  const items = [...menuEl.querySelectorAll('[role=menuitem]:not([disabled])')]; const i = items.indexOf(document.activeElement);
  if (ev.key === 'ArrowDown') { ev.preventDefault(); items[(i + 1) % items.length].focus(); }
  else if (ev.key === 'ArrowUp') { ev.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
}
let lastFocus = null;

function showRowMenu(anchor, x = 0, y = 0) {
  closeMenu();
  const group = multiple();
  const r = selectedRow(); if (!r && !group) return;
  lastFocus = document.activeElement;
  const item = (label, ic, fn, enabled = true) => h('button', { class: 'menu-item', type: 'button', role: 'menuitem', disabled: !enabled, on: { click: () => { closeMenu(); guarded(fn); } } }, h('span', { class: 'menu-ic' }, icon(ic, 16)), h('span', { text: label }));
  const statusList = r ? h('div', { class: 'menu-sub', hidden: true }, ctx.app.state.settings.statuses.map((s) => h('button', { class: 'menu-item', type: 'button', role: 'menuitem', on: { click: () => { closeMenu(); guarded(() => setStatus(r.Id, s.id)); } } }, h('span', { class: 'dot', vars: { '--c': s.color } }), h('span', { text: s.name })))) : null;
  const statusBtn = r ? h('button', { class: 'menu-item', type: 'button', role: 'menuitem', attrs: { 'aria-expanded': 'false' }, on: { click: () => { statusList.hidden = !statusList.hidden; statusBtn.setAttribute('aria-expanded', String(!statusList.hidden)); } } }, h('span', { class: 'menu-ic' }, icon('restore', 16)), h('span', { text: t('Change status') }), h('span', { class: 'menu-chev' }, icon('chevronDown', 14))) : null;
  // one ticked row: the full menu. Several ticked rows: only the commands that work on a group (they act on all the ticked rows).
  const bulkOpen = checkedRows().some((x) => !x.IsClosed);
  menuEl = group
    ? h('div', { class: 'menu', role: 'menu' },
      item(t('Log reminder'), 'bell', () => reminder(null), bulkOpen), item(t('Complete'), 'check', () => completeTask(null), bulkOpen),
      h('hr', { class: 'menu-sep' }), item(t('Duplicate'), 'copy', () => duplicateTask(null)), item(t('Delete'), 'trash', () => deleteTask(null)))
    : h('div', { class: 'menu', role: 'menu' },
      item(t('Open / edit'), 'edit', () => editTask(r.Id)), item(t('Log reminder'), 'bell', () => reminder(r.Id), !r.IsClosed), item(t('Complete'), 'check', () => completeTask(r.Id), !r.IsClosed),
      statusBtn, statusList, h('hr', { class: 'menu-sep' }), item(t('Duplicate'), 'copy', () => duplicateTask(r.Id)), item(t('Delete'), 'trash', () => deleteTask(r.Id)));
  document.body.append(menuEl);
  const mw = menuEl.offsetWidth; const mh = menuEl.offsetHeight;
  if (anchor) { const b = anchor.getBoundingClientRect(); x = b.right - mw; y = b.bottom + 4; }
  menuEl.style.setProperty('--x', Math.max(8, Math.min(x, window.innerWidth - mw - 8)) + 'px');
  menuEl.style.setProperty('--y', Math.max(8, Math.min(y, window.innerHeight - mh - 8)) + 'px');
  document.addEventListener('pointerdown', menuOutside, true);
  document.addEventListener('keydown', menuKey, true);
  menuEl.querySelector('[role=menuitem]').focus();
}

// ------------------------------------------------------------------ Task actions

async function openTaskLink(link) { await ctx.api.system.openExternal(link); }

export async function newTask() {
  if (await showTaskDialog()) { refreshAll(); showToast(t('Task created')); }
}
async function editTask(id) { if (!id) return; if (await showTaskDialog(id)) refreshAll(); }
async function deleteTask(id) {
  if (multiple()) return bulkDelete();
  if (!id) return;
  const tk = ctx.app.getTaskById(id); if (!tk) return;
  const ok = await showMessage({ title: t('Delete task {0}?', tk.code), text: t('«{0}» will be permanently deleted. A safety backup is created first.', tk.title) + (tk.folder ? '\n' + t('Its project folder «{0}» and everything in it will be deleted too.', tk.folder) : ''), yes: t('Delete'), no: t('Cancel'), danger: true, icon: 'warn' });
  if (ok) { await ctx.app.removeTask(id); refreshAll(); showToast(t('Task {0} deleted', tk.code)); }
}
async function duplicateTask(id) {
  if (multiple()) return bulkDuplicate();
  if (!id) return;
  const c = await ctx.app.copyTask(id);
  refreshAll(); ui.checked.clear(); ui.checked.add(c.id); ui.selectedId = c.id; applySelection(); updateActionButtons();
  const el = rowEl(c.id); el && el.scrollIntoView({ block: 'nearest' });
  showToast(t('Task duplicated as {0}', c.code));
}
async function reminder(id) {
  if (multiple()) return bulkReminder();
  if (!id) return;
  const tk = await ctx.app.addReminder(id);
  refreshTasks(); showToast(t('Reminder #{0} logged on {1}', tk.reminders, tk.code));
}
async function completeTask(id) {
  if (multiple()) return bulkComplete();
  if (!id) return;
  const tk = await ctx.app.completeTask(id);
  refreshAll(); showToast(t('Task {0} completed', tk.code));
}
async function setStatus(id, statusId) {
  const tk = await ctx.app.setTaskStatus(id, statusId);
  refreshAll(); showToast(`${tk.code} → ${ctx.app.getStatusById(statusId).name}`);
}
async function bulkDelete() {
  const ids = checkedIds(); if (ids.length < 2) return;
  if (!await showMessage({ title: t('Delete {0} selected tasks?', ids.length), text: t('These tasks will be permanently deleted. A safety backup is created first.') + (checkedRows().some((r) => ctx.app.getTaskById(r.Id)?.folder) ? '\n' + t('The project folders of these tasks and everything in them will be deleted too.') : ''), yes: t('Delete'), no: t('Cancel'), danger: true, icon: 'warn' })) return;
  const count = await ctx.app.removeTasks(ids);
  ui.checked.clear(); refreshAll(); showToast(t('{0} tasks deleted', count));
}
async function bulkReminder() {
  const ids = checkedIds(); if (ids.length < 2) return;
  const logged = await ctx.app.addReminders(ids);
  refreshTasks(); showToast(bulkResultText('{0} reminders logged', logged.length, ids.length - logged.length));
}
async function bulkComplete() {
  const ids = checkedIds(); if (ids.length < 2) return;
  const done = await ctx.app.completeTasks(ids);
  refreshAll(); showToast(bulkResultText('{0} tasks completed', done.length, ids.length - done.length));
}
async function bulkDuplicate() {
  const ids = checkedIds(); if (ids.length < 2) return;
  const copies = await ctx.app.copyTasks(ids);
  ui.checked.clear(); refreshAll();
  const last = copies[copies.length - 1]; ui.checked.add(last.id); ui.selectedId = last.id; applySelection(); updateActionButtons();
  showToast(t('{0} tasks duplicated', copies.length));
}

// ------------------------------------------------------------------ Keyboard, clock, system events

export function installGlobalHandlers() {
  document.addEventListener('keydown', (ev) => {
    if (dialogOpen() || menuEl) { if (ev.key === 'Escape' && ui.drawer) closeDrawer(); return; }
    const ctrl = ev.ctrlKey || ev.metaKey;
    if (ctrl && ev.key.toLowerCase() === 'n' && ui.view !== 'settings') { ev.preventDefault(); guarded(newTask); }
    else if (ctrl && ev.key.toLowerCase() === 'f' && isTableView(ui.view)) { ev.preventDefault(); ui.els.search.focus(); ui.els.search.select(); }
    else if (ev.key === 'F5') { ev.preventDefault(); guarded(async () => { await dayRollover(); refreshAll(); if (ui.view === 'today') refreshToday(); if (ui.view === 'settings') loadSettingsView(); }); }
    else if (ev.key === 'Escape' && ui.drawer) closeDrawer();
  });
  window.addEventListener('resize', () => { if (window.innerWidth > 768) closeDrawer(); });
}

/** Test-DayRollover (30 s tick, window activation, resume from sleep, tab visible again). */
export async function dayRollover() {
  const r = await ctx.app.checkDayRollover();
  if (!r.scores && !r.today && !r.folders) return;
  if (ui.view === 'today') refreshToday(); else if (ui.view !== 'settings') refreshTasks();
}

export function startClock() {
  clearInterval(ui.clockTimer);
  ui.clockTimer = setInterval(() => { dayRollover().catch((e) => ctx.api.system.log(String(e && e.message || e), 'ERROR')); }, 30000);
}

export { showUiError, syncTodayItems, eqi };
