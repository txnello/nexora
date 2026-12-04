// taskdialog.js - the task dialog (create / edit), its to-do editor, the calendar popup and the "Add from tasks" picker.
import { t, getLanguage } from '../core/i18n.js';
import { formatAppDate, parseAppDate, DATE_FORMATS } from '../core/config.js';
import { testTaskLink, TODO_MAX_ITEMS, TODO_MAX_LENGTH, convertToTodoList, isValidTaskCode } from '../core/tasks.js';
import { testStatusClosed } from '../core/priority.js';
import { formatDatePattern, parseDateValue, dateOnly, addDays, newId, eqi, getProp, psSort, compareValues, str } from '../core/utils.js';
import { h, icon, clear, append } from './dom.js';
import { ctx } from './ctx.js';
import { modal, field, setInvalid, uid, showMessage, showItemDialog, errorText, guarded, showUiError } from './common.js';

const CREATE = '__create__';

// ------------------------------------------------------------------ Calendar popup (replaces the WPF Calendar control)

/** Month grid. onPick(date) is called with a local date at 00:00. Esc / outside click close it. */
function openCalendar(anchor, initial, onPick) {
  const lang = getLanguage();
  const firstDay = Number.isInteger(ctx.app.state.settings.weekStart) ? ctx.app.state.settings.weekStart : 0; // chosen in Settings, Sunday by default
  let view = new Date((initial || new Date()).getFullYear(), (initial || new Date()).getMonth(), 1);
  const selected = initial ? dateOnly(initial) : null;
  const today = dateOnly(new Date());
  const title = h('div', { class: 'cal-title', attrs: { 'aria-live': 'polite' } });
  const grid = h('div', { class: 'cal-grid', attrs: { role: 'grid' } });
  const prev = h('button', { class: 'btn-ghost cal-nav', type: 'button', attrs: { 'aria-label': t('Previous month') } }, icon('chevronLeft', 16));
  const next = h('button', { class: 'btn-ghost cal-nav', type: 'button', attrs: { 'aria-label': t('Next month') } }, icon('chevronRight', 16));
  const pop = h('div', { class: 'cal-pop', attrs: { role: 'dialog', 'aria-label': t('Open calendar') } }, h('div', { class: 'cal-head' }, prev, title, next), grid);
  const render = () => {
    title.textContent = formatDatePattern(view, 'MMMM yyyy', lang);
    clear(grid);
    for (let i = 0; i < 7; i++) {
      const d = new Date(2023, 0, 1 + ((firstDay + i) % 7)); // 2023-01-01 is a Sunday
      grid.append(h('div', { class: 'cal-dow', text: new Intl.DateTimeFormat(lang, { weekday: 'short' }).format(d).slice(0, 3) }));
    }
    const first = new Date(view.getFullYear(), view.getMonth(), 1);
    const offset = (first.getDay() - firstDay + 7) % 7;
    for (let i = 0; i < 42; i++) {
      const d = new Date(view.getFullYear(), view.getMonth(), 1 - offset + i);
      const other = d.getMonth() !== view.getMonth();
      const isSel = selected && d.getTime() === selected.getTime();
      const b = h('button', {
        class: 'cal-day' + (other ? ' other' : '') + (isSel ? ' selected' : '') + (d.getTime() === today.getTime() ? ' today' : ''), type: 'button', text: String(d.getDate()),
        attrs: { 'aria-label': formatDatePattern(d, 'd MMMM yyyy', lang), 'aria-pressed': isSel ? 'true' : 'false' },
        on: { click: () => { close(); onPick(d); } },
      });
      grid.append(b);
    }
  };
  prev.addEventListener('click', () => { view = new Date(view.getFullYear(), view.getMonth() - 1, 1); render(); });
  next.addEventListener('click', () => { view = new Date(view.getFullYear(), view.getMonth() + 1, 1); render(); });
  const outside = (e) => { if (!pop.contains(e.target) && !anchor.contains(e.target)) close(); };
  const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); anchor.focus(); } };
  function close() { document.removeEventListener('pointerdown', outside, true); pop.removeEventListener('keydown', key, true); document.removeEventListener('keydown', key, true); pop.remove(); }
  render();
  // inside the (modal) dialog so it stays in the top layer
  const host = anchor.closest('dialog') || document.body;
  host.append(pop);
  const r = anchor.getBoundingClientRect();
  const hr = host.getBoundingClientRect();
  pop.style.setProperty('--left', Math.max(8, Math.min(r.left - hr.left, hr.width - 296)) + 'px');
  pop.style.setProperty('--top', (r.bottom - hr.top + 4) + 'px');
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', key, true);
  const sel = grid.querySelector('.selected') || grid.querySelector('.today') || grid.querySelector('.cal-day:not(.other)');
  if (sel) sel.focus();
  return { close };
}

// ------------------------------------------------------------------ Inline edit (double-click / edit button on a to-do)

export function startInlineEdit(label, id, commit, refresh) {
  const parent = label.parentNode;
  if (!parent) return;
  const box = h('input', { type: 'text', class: 'inline-edit', maxLength: TODO_MAX_LENGTH, value: label.textContent, autocomplete: 'off' });
  const old = label.textContent;
  let finished = false;
  const finish = async (save) => {
    if (finished) return;
    finished = true;
    try {
      const text = box.value.trim();
      if (save && text !== '' && text !== old) await commit(id, text);
    } catch (e) { await showUiError(e); } finally { refresh(); }
  };
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
  });
  box.addEventListener('blur', () => finish(true));
  parent.replaceChild(box, label);
  box.focus(); box.select();
}

// ------------------------------------------------------------------ Drag-reorder helper (HTML5 drag & drop + keyboard Alt+Arrows)

/**
 * Makes `row` a drag source (through its grip) and drop target for a list. `kind` separates the lists.
 * onMove(fromId, toId) reorders. The up/down buttons and Alt+ArrowUp/Down on the grip are the non-drag alternative.
 */
export function makeReorderable({ row, grip, id, kind, onMove, neighbours }) {
  grip.draggable = true;
  grip.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('text/plain', id);
    e.dataTransfer.setData('application/x-nexora-' + kind, id);
    e.dataTransfer.effectAllowed = 'move';
    row.classList.add('dragging');
    try { e.dataTransfer.setDragImage(row, 12, 12); } catch { /* optional */ }
  });
  grip.addEventListener('dragend', () => row.classList.remove('dragging'));
  row.addEventListener('dragover', (e) => {
    if (![...e.dataTransfer.types].includes('application/x-nexora-' + kind)) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move'; row.classList.add('drop-target');
  });
  row.addEventListener('dragleave', () => row.classList.remove('drop-target'));
  row.addEventListener('drop', (e) => {
    row.classList.remove('drop-target');
    const from = e.dataTransfer.getData('application/x-nexora-' + kind);
    if (!from) return;
    e.preventDefault();
    if (!eqi(from, id)) onMove(from, id);
  });
  grip.addEventListener('keydown', (e) => {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const n = neighbours();
    const target = e.key === 'ArrowUp' ? n.prev : n.next;
    if (target) onMove(id, target);
  });
}

export function reorderButtons({ id, neighbours, onMove }) {
  const mk = (name, tip, dir) => h('button', { class: 'btn-ghost icon-btn touch-only', type: 'button', attrs: { title: tip, 'aria-label': tip }, on: { click: () => { const n = neighbours(); const target = dir < 0 ? n.prev : n.next; if (target) onMove(id, target); } } }, icon(name, 16));
  return [mk('up', t('Move up'), -1), mk('down', t('Move down'), 1)];
}

// ------------------------------------------------------------------ Task dialog

/** Show-TaskDialog. Returns Promise<boolean>: true if something was saved (task, reminder, deletion). */
export function showTaskDialog(taskId = '') {
  const app = ctx.app;
  const st = app.state.settings;
  const editing = !!taskId;
  let task = null;
  let changed = false;
  const todos = [];
  const last = { status: null, priority: null, referent: '', project: '', client: '' };
  const lang = getLanguage();

  const code = h('input', { type: 'text', id: uid(), class: 'mono', maxLength: 25, autocomplete: 'off', spellcheck: false });
  const title = h('input', { type: 'text', id: uid(), maxLength: 200, autocomplete: 'off' });
  const desc = h('textarea', { id: uid(), rows: 5, class: 'desc', spellcheck: true });
  const link = h('input', { type: 'url', id: uid(), maxLength: 2048, autocomplete: 'off', spellcheck: false, inputMode: 'url', title: t('Only absolute HTTP or HTTPS links are supported.') });
  const sClient = h('select', { id: uid() });
  const sProject = h('select', { id: uid() });
  const sReferent = h('select', { id: uid() });
  const sStatus = h('select', { id: uid() });
  const sPriority = h('select', { id: uid() });
  const due = h('input', { type: 'text', id: uid(), maxLength: 40, autocomplete: 'off', placeholder: t('e.g. {0}', formatAppDate(new Date(), st)) });
  const calBtn = h('button', { class: 'btn-ghost cal-btn', type: 'button', attrs: { title: t('Open calendar'), 'aria-label': t('Open calendar') } }, icon('calendar', 16));
  const statusDot = h('span', { class: 'dot', attrs: { 'aria-hidden': 'true' } });
  const priorityDot = h('span', { class: 'dot', attrs: { 'aria-hidden': 'true' } });
  const error = h('p', { class: 'form-error', attrs: { role: 'alert', hidden: true } });
  const todoList = h('div', { class: 'todo-list' });
  const todoEmpty = h('p', { class: 'muted small todo-empty', text: t('No to-dos yet. Add the first step below.') });
  const todoCount = h('span', { class: 'muted small' });
  const todoNew = h('input', { type: 'text', id: uid(), maxLength: TODO_MAX_LENGTH, autocomplete: 'off', placeholder: t('Add a to-do and press Enter…') });
  const todoAdd = h('button', { class: 'btn', type: 'button', attrs: { title: t('Add the to-do') } }, icon('plus', 16), h('span', { text: t('Add') }));
  const meta = h('p', { class: 'muted small meta' });

  // side panel
  const score = h('span', { class: 'side-score', text: '—' });
  const scoreBar = h('div', { class: 'bar', attrs: { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100 } }, h('span'));
  const breakdown = h('div', { class: 'muted small breakdown' });
  const remCount = h('span', { class: 'side-count', text: '0' });
  const remLast = h('p', { class: 'muted small', text: t('No reminders logged') });
  const btnRemind = h('button', { class: 'btn btn-primary', type: 'button' }, icon('bell', 16), h('span', { text: t('Log reminder') }));
  const btnUnRemind = h('button', { class: 'btn', type: 'button', attrs: { title: t('Undo the last reminder (misclick)'), 'aria-label': t('Undo the last reminder (misclick)') } }, icon('restore', 16));
  const history = h('ul', { class: 'history' });
  // project folder: optional, at most one per task; created / opened / deleted right away (not with Save)
  const folderNone = h('p', { class: 'muted small', text: t('No project folder.') });
  const folderName = h('p', { class: 'mono small folder-name', hidden: true });
  const btnFolderCreate = h('button', { class: 'btn', type: 'button' }, icon('byproject', 16), h('span', { text: t('Create folder') }));
  const btnFolderOpen = h('button', { class: 'btn', type: 'button' }, icon('byproject', 16), h('span', { text: t('Open folder') }));
  const btnFolderDelete = h('button', { class: 'btn', type: 'button', attrs: { title: t('Delete the project folder and its content'), 'aria-label': t('Delete the project folder and its content') } }, h('span', { class: 'danger-text' }, icon('trash', 16)), h('span', { text: t('Delete folder') }));
  const side = h('aside', { class: 'task-side' },
    h('div', { class: 'card pad' }, h('div', { class: 'row-between' }, h('span', { class: 'muted', text: t('Priority score') }), score), scoreBar, breakdown),
    h('div', { class: 'card pad' }, h('div', { class: 'row-between' }, h('span', { class: 'muted', text: t('Reminders received') }), remCount), remLast, h('div', { class: 'row-gap' }, btnRemind, btnUnRemind)),
    h('div', { class: 'card pad' }, h('div', { class: 'muted', text: t('Project folder') }), folderNone, folderName, h('div', { class: 'row-gap' }, btnFolderCreate, btnFolderOpen, btnFolderDelete)),
    h('div', { class: 'card pad history-card' }, h('div', { class: 'muted', text: t('History') }), history));

  const btnDelete = h('button', { class: 'btn-ghost danger-text', type: 'button' }, icon('trash', 16), h('span', { text: t('Delete') }));
  const btnCancel = h('button', { class: 'btn', type: 'button', text: t('Cancel') });
  const btnSave = h('button', { class: 'btn btn-primary', type: 'button', text: t('Save') });
  const heading = h('h2', { class: 'dlg-title', text: t('New task') });

  const chip = (text, fn) => h('button', { class: 'chip', type: 'button', text, on: { click: fn } });
  const form = h('div', { class: 'task-form' },
    h('div', { class: 'grid-2 code-title' }, field(t('Code *'), code), field(t('Title *'), title)),
    field(t('Description'), desc),
    field(t('Link'), link),
    h('div', { class: 'grid-2' }, field(t('Client'), sClient), field(t('Project'), sProject)),
    h('div', { class: 'grid-2' }, field(t('Owner'), sReferent), field(t('Status *'), h('div', { class: 'select-dot' }, statusDot, sStatus), { }) ),
    h('div', { class: 'grid-2' },
      h('div', { class: 'field' }, h('label', { class: 'field-label', text: t('Due date'), attrs: { for: due.id } }), h('div', { class: 'input-with-btn' }, due, calBtn),
        h('div', { class: 'chips' }, chip(t('Today'), () => { due.value = formatAppDate(new Date(), st); due.dispatchEvent(new Event('input')); }),
          chip(t('Tomorrow'), () => { due.value = formatAppDate(addDays(new Date(), 1), st); due.dispatchEvent(new Event('input')); }),
          chip(t('+7 days'), () => { due.value = formatAppDate(addDays(new Date(), 7), st); due.dispatchEvent(new Event('input')); }),
          chip(t('None'), () => { due.value = ''; due.dispatchEvent(new Event('input')); }))),
      field(t('Manual priority *'), h('div', { class: 'select-dot' }, priorityDot, sPriority))),
    error,
    h('div', { class: 'row-between todo-head' }, h('span', { class: 'field-label nomargin', text: t('To-do') }), todoCount),
    h('div', { class: 'card pad todo-card' }, todoList, todoEmpty, h('div', { class: 'todo-new' }, todoNew, todoAdd)),
    meta);

  const m = modal({
    cls: 'dlg-task' + (editing ? ' with-side' : ''), label: t('New task'),
    onEsc: (api) => api.close(changed),
    content: [h('div', { class: 'dlg-body task-body' }, heading,
      h('div', { class: 'task-cols' }, h('div', { class: 'task-main' }, form), editing ? side : null),
      h('div', { class: 'dlg-actions split' }, editing ? btnDelete : h('span'), h('span', { class: 'actions-right' }, btnCancel, btnSave)))],
  });

  // ---- selects
  const option = (value, text, selected = false) => h('option', { value, text, selected });
  const nameItems = (list, none, createText, current) => {
    const seen = new Set(); const out = [{ name: none, value: '' }];
    for (const n of list) { if (n && !seen.has(n)) { seen.add(n); out.push({ name: n, value: n }); } }
    if (current && !seen.has(current)) out.push({ name: current, value: current });
    out.push({ name: createText, value: CREATE });
    return out;
  };
  const referentNames = (current) => {
    const names = []; const seen = new Set();
    for (const r of st.referents) { const n = str(r.name); if (n && !seen.has(n)) { seen.add(n); names.push(n); } }
    for (const n of app.getReferents()) if (n && !seen.has(n)) { seen.add(n); names.push(n); }
    return nameItems(names, t('(no owner)'), t('Create new owner…'), current);
  };
  const fill = (sel, items, current) => {
    clear(sel);
    let matched = false;
    for (const it of items) {
      const isSel = it.value !== CREATE && eqi(it.value, current);
      if (isSel) matched = true;
      sel.append(option(it.value, it.name, isSel));
    }
    if (!matched) sel.selectedIndex = 0;
  };
  const fillStatus = (current) => {
    clear(sStatus);
    for (const s of st.statuses) sStatus.append(option(s.id, s.name, eqi(s.id, current)));
    sStatus.append(option(CREATE, t('Create new status…')));
    syncDots();
  };
  const fillPriority = (current) => {
    clear(sPriority);
    for (const p of psSort(st.priorities, (a, b) => compareValues(Number(a.value), Number(b.value)))) sPriority.append(option(p.id, p.name, eqi(p.id, current)));
    sPriority.append(option(CREATE, t('Create new priority level…')));
    syncDots();
  };
  function syncDots() {
    const s = app.getStatusById(sStatus.value); const p = app.getPriorityById(sPriority.value);
    statusDot.style.setProperty('--c', s ? s.color : 'transparent');
    priorityDot.style.setProperty('--c', p ? p.color : 'transparent');
  }

  // ---- initial values
  let curReferent; let curProject; let curClient; let curStatus; let curPriority;
  if (editing) {
    task = app.getTaskById(taskId);
    if (!task) throw new Error(t('Task not found.'));
    heading.textContent = t('{0} · edit task', task.code);
    code.value = task.code; title.value = task.title; desc.value = task.description ?? ''; link.value = str(task.link);
    curReferent = str(task.referent); curProject = str(task.project); curClient = str(task.client);
    curStatus = task.statusId; curPriority = task.priorityId;
    due.value = task.dueDate ? formatAppDate(task.dueDate, st) : '';
    for (const it of convertToTodoList(getProp(task, 'todos', null))) todos.push({ id: it.id, text: it.text, done: !!it.done });
  } else {
    const d = app.getDefaultTaskInput();
    code.value = d.Code; link.value = d.Link;
    curReferent = str(d.Referent); curProject = str(d.Project); curClient = str(d.Client);
    curStatus = d.StatusId; curPriority = d.PriorityId;
  }
  last.status = curStatus; last.priority = curPriority; last.referent = curReferent; last.project = curProject; last.client = curClient;
  fillStatus(curStatus); fillPriority(curPriority);
  fill(sReferent, referentNames(curReferent), curReferent);
  fill(sProject, nameItems(app.getProjects(), t('(no project)'), t('Create new project…'), curProject), curProject);
  fill(sClient, nameItems(app.getClients(), t('(no client)'), t('Create new client…'), curClient), curClient);

  // "Create new …" entries open the item dialog and come back with the new item selected
  const createWatch = (sel, key, make) => sel.addEventListener('change', async () => {
    if (sel.value !== CREATE) { last[key] = sel.value; setInvalid(sel, false); syncDots(); return; }
    // restore the previous selection first, as the WPF version does
    sel.value = last[key] ?? '';
    const created = await make();
    if (created !== null && created !== undefined) { last[key] = created; setInvalid(sel, false); }
    syncDots();
  });
  createWatch(sStatus, 'status', async () => {
    let id = null;
    const saved = await showItemDialog({
      title: t('New status'), initial: { Name: '', Color: '#3B82F6', IsClosed: false, Value: 10 }, showValue: true, showClosed: true,
      valueLabel: t('Score weight (1-10, 10 = no reduction) *'), valueMin: 1, valueMax: 10, valueInteger: true,
      onSave: async (d) => { id = (await app.addStatus(d.Name, d.Color, d.IsClosed, Math.trunc(d.Value))).id; },
    });
    if (!saved) return null;
    fillStatus(id); return id;
  });
  createWatch(sPriority, 'priority', async () => {
    let id = null;
    const max = Math.max(...st.priorities.map((x) => Number(x.value)));
    const saved = await showItemDialog({
      title: t('New priority level'), initial: { Name: '', Value: max + 1, Color: '#F97316' }, showValue: true,
      onSave: async (d) => { id = (await app.addPriorityLevel(d.Name, d.Value, d.Color)).id; },
    });
    if (!saved) return null;
    fillPriority(id); return id;
  });
  const simple = (sel, key, titleKey, adder, itemsFn) => createWatch(sel, key, async () => {
    let name = null;
    const saved = await showItemDialog({
      title: t(titleKey), initial: { Name: '', Color: '#6B7280', IsClosed: false }, showColor: false, maxName: 80,
      onSave: async (d) => { name = (await adder(d.Name)).name; },
    });
    if (!saved) return null;
    fill(sel, itemsFn(name), name); return name;
  });
  simple(sReferent, 'referent', 'New owner', (n) => app.addReferent(n), (n) => referentNames(n));
  simple(sProject, 'project', 'New project', (n) => app.addProject(n), (n) => nameItems(app.getProjects(), t('(no project)'), t('Create new project…'), n));
  simple(sClient, 'client', 'New client', (n) => app.addClient(n), (n) => nameItems(app.getClients(), t('(no client)'), t('Create new client…'), n));

  // ---- live validation hints (the field turns valid as soon as it is fixed)
  code.addEventListener('input', () => {
    const c = code.value.trim();
    if (isValidTaskCode(c) && !app.state.tasks.some((x) => !eqi(x.id, taskId) && eqi(x.code, c))) setInvalid(code, false);
  });
  title.addEventListener('input', () => { if (title.value.trim().length > 0 && title.value.length <= 200) setInvalid(title, false); });
  desc.addEventListener('input', () => { if (desc.value.length <= 10000) setInvalid(desc, false); });
  link.addEventListener('input', () => { if (testTaskLink(link.value)) setInvalid(link, false); });
  due.addEventListener('input', () => { if (due.value.trim() === '' || parseAppDate(due.value, st)) setInvalid(due, false); });
  calBtn.addEventListener('click', () => {
    const d = parseAppDate(due.value, st) || dateOnly(new Date());
    openCalendar(calBtn, d, (picked) => { due.value = formatAppDate(picked, st); due.dispatchEvent(new Event('input')); due.focus(); });
  });

  // ---- to-do editor
  const neighbours = (id) => { const i = todos.findIndex((x) => x.id === id); return { prev: i > 0 ? todos[i - 1].id : null, next: i >= 0 && i < todos.length - 1 ? todos[i + 1].id : null }; };
  const moveTodo = (from, to) => {
    const a = todos.findIndex((x) => eqi(x.id, from)); const b = todos.findIndex((x) => eqi(x.id, to));
    if (a < 0 || b < 0 || a === b) return;
    const [it] = todos.splice(a, 1); todos.splice(b, 0, it); renderTodos();
  };
  function renderTodos() {
    clear(todoList);
    for (const item of todos) {
      const label = h('span', { class: 'todo-text' + (item.done ? ' done' : ''), text: item.text, attrs: { title: t('Double-click to edit') } });
      const check = h('input', { type: 'checkbox', checked: item.done, attrs: { 'aria-label': item.text } });
      const grip = h('button', { class: 'grip btn-ghost', type: 'button', attrs: { title: t('Drag to reorder'), 'aria-label': t('Drag to reorder') } }, icon('grip', 14));
      const edit = h('button', { class: 'btn-ghost icon-btn touch-only', type: 'button', attrs: { title: t('Double-click to edit'), 'aria-label': t('Double-click to edit') } }, icon('edit', 16));
      const remove = h('button', { class: 'btn-ghost icon-btn', type: 'button', attrs: { title: t('Remove the to-do'), 'aria-label': t('Remove the to-do') } }, icon('x', 16));
      const row = h('div', { class: 'todo-row' }, grip, check, label, ...reorderButtons({ id: item.id, neighbours: () => neighbours(item.id), onMove: moveTodo }), edit, remove);
      const doEdit = () => startInlineEdit(label, item.id, (id, text) => { const f = todos.find((x) => x.id === id); if (f) f.text = text; }, renderTodos);
      label.addEventListener('dblclick', doEdit); edit.addEventListener('click', doEdit);
      check.addEventListener('change', () => { item.done = check.checked; label.classList.toggle('done', item.done); updateTodoCount(); });
      remove.addEventListener('click', () => { todos.splice(todos.indexOf(item), 1); renderTodos(); });
      makeReorderable({ row, grip, id: item.id, kind: 'task-todo', onMove: moveTodo, neighbours: () => neighbours(item.id) });
      todoList.append(row);
    }
    updateTodoCount();
  }
  function updateTodoCount() {
    const done = todos.filter((x) => x.done).length;
    todoCount.textContent = todos.length > 0 ? `${done}/${todos.length}` : '—';
    todoEmpty.hidden = todos.length > 0;
  }
  const addTodoFromInput = () => {
    const text = todoNew.value.trim();
    if (text === '') return;
    if (todos.length >= TODO_MAX_ITEMS) throw new Error(t('A task can have at most {0} to-dos.', TODO_MAX_ITEMS));
    todos.push({ id: newId(), text, done: false });
    todoNew.value = '';
    renderTodos();
  };
  todoNew.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.stopPropagation(); try { addTodoFromInput(); } catch (err) { error.textContent = errorText(err); error.hidden = false; } }
  });
  todoAdd.addEventListener('click', () => { try { addTodoFromInput(); } catch (err) { error.textContent = errorText(err); error.hidden = false; } todoNew.focus(); });
  renderTodos();

  // ---- side panel
  function updateSide() {
    if (!editing) return;
    const tk = app.getTaskById(taskId);
    if (!tk) return;
    const closed = testStatusClosed(tk.statusId, st.statuses);
    const fmt = (n) => (lang === 'it' ? n.toFixed(1).replace('.', ',') : n.toFixed(1));
    const whole = (n) => String(Math.round(n));
    if (closed) {
      score.textContent = '—'; scoreBar.firstChild.style.setProperty('--w', '0%'); scoreBar.setAttribute('aria-valuenow', 0);
      breakdown.textContent = t('Closed task: excluded from the priority ranking.');
    } else {
      const b = app.getScoreBreakdown(tk); const w = st.scoring.weights;
      score.textContent = fmt(b.Total); scoreBar.firstChild.style.setProperty('--w', Math.max(0, Math.min(100, b.Total)) + '%'); scoreBar.setAttribute('aria-valuenow', Math.round(b.Total));
      const lines = [`${t('Priority')}: ${whole(b.Priority)}  ×${w.priority}%`, `${t('Due date')}: ${whole(b.Deadline)}  ×${w.deadline}%`,
        `${t('Reminders')}: ${whole(b.Reminders)}  ×${w.reminders}%`, `${t('Age')}: ${whole(b.Age)}  ×${w.age}%`];
      if (b.StatusValue < 10) lines.push(`${t('Status weight')}: ×${b.StatusValue}/10`);
      breakdown.textContent = lines.join('\n');
    }
    remCount.textContent = String(tk.reminders);
    const lastRem = parseDateValue(tk.lastReminderAt);
    remLast.textContent = lastRem ? t('Last: ') + formatDatePattern(lastRem, st.dateFormat + ' HH:mm', lang) : t('No reminders logged');
    btnRemind.disabled = closed; btnUnRemind.disabled = !(Number(tk.reminders) > 0);
    const hasFolder = !!tk.folder;
    folderNone.hidden = hasFolder; folderName.hidden = !hasFolder; folderName.textContent = tk.folder || ''; folderName.title = tk.folder || '';
    btnFolderCreate.hidden = hasFolder; btnFolderOpen.hidden = !hasFolder; btnFolderDelete.hidden = !hasFolder;
    btnFolderCreate.disabled = closed || ctx.api.kind !== 'electron';
    btnFolderCreate.title = closed ? t('A project folder cannot be created for a completed task.') : ctx.api.kind !== 'electron' ? t('Project folders are only available in the desktop application.') : t('Create a folder for the files of this task');
    const fmtAt = (v) => formatDatePattern(parseDateValue(v), st.dateFormat + ' HH:mm', lang);
    let metaText = t('Created {0}  ·  Last modified {1}', fmtAt(tk.createdAt), fmtAt(tk.updatedAt));
    if (parseDateValue(tk.completedAt)) metaText += t('  ·  Completed {0}', fmtAt(tk.completedAt));
    meta.textContent = metaText;
    clear(history);
    for (const e of app.getTaskHistory(tk.id)) history.append(h('li', {}, h('div', { class: 'hist-text', text: e.text }), h('div', { class: 'muted tiny', text: fmtAt(e.at) })));
  }
  btnRemind.addEventListener('click', () => guarded(async () => { await app.addReminder(taskId); changed = true; updateSide(); }));
  btnUnRemind.addEventListener('click', () => guarded(async () => { await app.undoReminder(taskId); changed = true; updateSide(); }));
  btnFolderCreate.addEventListener('click', () => guarded(async () => { await app.createProjectFolder(taskId); changed = true; updateSide(); ctx.toast(t('Project folder created')); }));
  btnFolderOpen.addEventListener('click', () => guarded(async () => {
    try { await app.openProjectFolder(taskId); } finally { changed = true; updateSide(); } // if the folder is gone the link was removed
  }));
  btnFolderDelete.addEventListener('click', async () => {
    const tk = app.getTaskById(taskId); if (!tk || !tk.folder) return;
    const ok = await showMessage({ title: t('Delete the project folder?'), text: t('The folder «{0}» and everything in it will be permanently deleted. This cannot be undone.', tk.folder), yes: t('Delete'), no: t('Cancel'), danger: true, icon: 'warn' });
    if (ok) await guarded(async () => { await app.deleteProjectFolder(taskId); changed = true; updateSide(); ctx.toast(t('Project folder deleted')); });
  });
  btnDelete.addEventListener('click', async () => {
    const tk = app.getTaskById(taskId);
    const ok = await showMessage({ title: t('Delete task {0}?', tk.code), text: t('«{0}» will be permanently deleted. A safety backup is created first.', tk.title) + (tk.folder ? '\n' + t('Its project folder «{0}» and everything in it will be deleted too.', tk.folder) : ''), yes: t('Delete'), no: t('Cancel'), danger: true, icon: 'warn' });
    if (ok) await guarded(async () => { await app.removeTask(taskId); changed = true; m.close(changed); });
  });
  btnCancel.addEventListener('click', () => m.close(changed));
  updateSide();
  if (editing) app.syncProjectFolders().then((n) => { if (n > 0) { changed = true; updateSide(); } }).catch(() => {}); // a folder deleted outside NEXORA disappears from the task
  if (!editing) heading.textContent = t('New task');

  // ---- save
  async function save() {
    error.hidden = true;
    for (const f of [code, title, desc, link, due, sClient, sProject, sReferent, sStatus, sPriority]) setInvalid(f, false);
    try {
      let dueDate = null;
      if (due.value.trim() !== '') {
        dueDate = parseAppDate(due.value, st);
        if (!dueDate) {
          setInvalid(due, true);
          const fmt = lang === 'it' ? st.dateFormat.replace('yyyy', 'aaaa').replace('dd', 'gg') : st.dateFormat;
          throw new Error(t('The due date is not a valid date. Expected format: {0}  (or use the calendar).', fmt));
        }
      }
      addTodoFromInput(); // a to-do typed but not added yet is kept
      const val = (sel) => (sel.value === CREATE ? '' : sel.value);
      const input = {
        Todos: todos.map((x) => ({ ...x })), Code: code.value, Title: title.value, Description: desc.value, Link: link.value,
        Referent: val(sReferent), Client: val(sClient), Project: val(sProject), StatusId: val(sStatus), PriorityId: val(sPriority), DueDate: dueDate,
      };
      fieldErrors(input);
      if (editing) await app.updateTask(taskId, input); else await app.addTask(input);
      changed = true;
      m.close(changed);
    } catch (e) { error.textContent = errorText(e); error.hidden = false; error.scrollIntoView({ block: 'nearest' }); }
  }
  function fieldErrors(input) {
    const c = String(input.Code).trim();
    let bad = !isValidTaskCode(c);
    if (!bad && app.state.tasks.some((x) => !eqi(x.id, taskId) && eqi(x.code, c))) bad = true;
    setInvalid(code, bad);
    setInvalid(title, String(input.Title).trim().length === 0 || String(input.Title).length > 200);
    setInvalid(sReferent, String(input.Referent).trim().length > 80);
    setInvalid(sProject, String(input.Project).trim().length > 80);
    setInvalid(sClient, String(input.Client).trim().length > 80);
    setInvalid(desc, String(input.Description).length > 10000);
    setInvalid(link, !testTaskLink(String(input.Link)));
    setInvalid(sStatus, !app.getStatusById(input.StatusId));
    setInvalid(sPriority, !app.getPriorityById(input.PriorityId));
  }
  btnSave.addEventListener('click', save);
  m.dlg.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); } });
  if (!editing) queueMicrotask(() => title.focus());
  m.dlg.__nx = { save, fields: { code, title, desc, link, due, sClient, sProject, sReferent, sStatus, sPriority, todoNew }, todos };
  return m.done.then(() => changed);
}

// ------------------------------------------------------------------ To-do picker (Today's to-dos -> "Add from tasks…")

/** Returns Promise<[{taskId, todoId}] | null>. */
export function showTodoPicker() {
  const app = ctx.app;
  const eligible = app.getEligibleTodos();
  const selected = new Map();
  const search = h('input', { type: 'search', id: uid(), autocomplete: 'off', placeholder: t('Search task code, task title or to-do…'), attrs: { 'aria-label': t('Search task code, task title or to-do…') } });
  const list = h('div', { class: 'pick-list' });
  const empty = h('p', { class: 'muted pick-empty', hidden: true });
  const count = h('span', { class: 'muted' });
  const add = h('button', { class: 'btn btn-primary', type: 'button', text: t('Add selected'), disabled: true });
  const cancel = h('button', { class: 'btn', type: 'button', text: t('Cancel') });
  const m = modal({
    cls: 'dlg-picker', label: t('Add from tasks'), onEsc: (api) => api.close(null),
    content: [h('div', { class: 'dlg-body picker-body' },
      h('h2', { class: 'dlg-title', text: t('Add from tasks') }),
      h('p', { class: 'muted', text: t('Tick the to-dos to add to today. They stay in their task and stay linked: completing one here completes it there too.') }),
      h('div', { class: 'search-box' }, icon('search', 16), search),
      h('div', { class: 'card pick-card' }, list, empty),
      h('div', { class: 'dlg-actions split' }, count, h('span', { class: 'actions-right' }, cancel, add)))],
  });
  const update = () => {
    count.textContent = selected.size > 0 ? t('{0} selected', selected.size) : '';
    add.disabled = selected.size === 0;
  };
  const render = () => {
    const q = search.value.trim().toLowerCase();
    clear(list);
    let shown = 0; let lastTask = null;
    for (const e of eligible) {
      if (q && !str(e.Task.code).toLowerCase().includes(q) && !str(e.Task.title).toLowerCase().includes(q) && !str(e.Todo.text).toLowerCase().includes(q)) continue;
      if (lastTask !== e.Task.id) { list.append(h('div', { class: 'pick-head', text: `${e.Task.code} · ${e.Task.title}` })); lastTask = e.Task.id; }
      const key = `${e.Task.id}|${e.Todo.id}`;
      const cb = h('input', { type: 'checkbox', checked: selected.has(key) });
      cb.addEventListener('change', () => { if (cb.checked) selected.set(key, { taskId: String(e.Task.id), todoId: String(e.Todo.id) }); else selected.delete(key); update(); });
      list.append(h('label', { class: 'check pick-item' }, cb, h('span', { text: String(e.Todo.text) })));
      shown++;
    }
    empty.hidden = shown !== 0;
    empty.textContent = eligible.length === 0 ? t('There are no open to-dos in open tasks to add.') : t('No to-do matches your search.');
    update();
  };
  search.addEventListener('input', render);
  cancel.addEventListener('click', () => m.close(null));
  add.addEventListener('click', () => m.close(selected.size > 0 ? [...selected.values()] : null));
  render();
  queueMicrotask(() => search.focus());
  return m.done.then((v) => v || null);
}

export { CREATE, DATE_FORMATS };
