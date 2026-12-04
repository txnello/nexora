// settings.js - the Settings page (statuses, priorities, clients, projects, owners, engine, preferences, startup, backups).
import { t, getLanguage } from '../core/i18n.js';
import { getDateFormats } from '../core/config.js';
import { parseRetentionInput, DEFAULT_RETENTION_DAYS } from '../core/folders.js';
import { getStatusScoreValue } from '../core/priority.js';
import { getBackupReasonLabel } from '../core/app.js';
import { redistributeWeights } from '../core/queries.js';
import { psSort, compareValues, eqi, formatDatePattern, formatDatePattern as fmtPattern } from '../core/utils.js';
import { h, icon, clear } from './dom.js';
import { ctx } from './ctx.js';
import { showItemDialog, showMessage, showDataFolderChoice, setInvalid, parseNumber, guarded, uid, errorText } from './common.js';

const sel = { statuses: null, priorities: null, referents: null, projects: null, clients: null, backup: null };
const els = {};

/** A selectable list (role=listbox). Keyboard: arrows; click / Enter selects. */
function listBox(key, { height = 170 }) {
  const box = h('ul', { class: 'listbox', role: 'listbox', tabIndex: 0, vars: { '--lh': height + 'px' }, attrs: { 'aria-label': key } });
  box.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [...box.children];
    if (items.length === 0) return;
    e.preventDefault();
    let i = items.findIndex((x) => x.dataset.id === sel[key]);
    i = e.key === 'ArrowDown' ? Math.min(items.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1);
    sel[key] = items[i].dataset.id; mark(box, key); items[i].scrollIntoView({ block: 'nearest' });
  });
  return box;
}
function mark(box, key) {
  for (const li of box.children) { const on = li.dataset.id === sel[key]; li.classList.toggle('selected', on); li.setAttribute('aria-selected', on ? 'true' : 'false'); }
}
function fillList(box, key, items, render) {
  clear(box);
  if (sel[key] && !items.some((x) => x.id === sel[key])) sel[key] = null;
  for (const it of items) {
    const li = h('li', { class: 'list-item', role: 'option', dataset: { id: it.id }, on: { click: () => { sel[key] = it.id; mark(box, key); } } }, render(it));
    box.append(li);
  }
  mark(box, key);
}

const dotName = (it, kind) => [h('span', { class: 'dot', vars: { '--c': it.color } }), h('span', { class: 'li-name', text: it.name }), h('span', { class: 'muted small li-kind', text: kind })];
const iconName = (iconId) => (it) => [h('span', { class: 'li-icon' }, icon(iconId, 16)), h('span', { class: 'li-name', text: it.name })];

function needSelection(key, what) {
  if (!sel[key]) { ctx.toast(t('First select {0} from the list', what), true); return null; }
  return sel[key];
}

/** A settings card with a list on the left and the action buttons on the right (below the list on narrow screens). */
function listCard({ title, desc, key, height, buttons }) {
  const box = listBox(key, { height });
  els[key] = box;
  return h('section', { class: 'card pad set-card' },
    h('div', { class: 'set-main' }, h('h3', { class: 'section-title', text: title }), h('p', { class: 'muted set-desc', text: desc }), box),
    h('div', { class: 'set-buttons' }, buttons));
}

const btn = (text, onClick, cls = '') => h('button', { class: 'btn ' + cls, type: 'button', text, on: { click: () => guarded(onClick) } });
function moveButtons(key, what, mover) {
  const mk = (name, tip, dir) => h('button', { class: 'btn', type: 'button', attrs: { title: tip, 'aria-label': tip }, on: { click: () => guarded(async () => { const id = needSelection(key, what); if (id) { await mover(id, dir); loadSettingsView(); ctx.refreshFilters?.(); } }) } }, icon(name, 16));
  return h('div', { class: 'btn-pair' }, mk('up', t('Move up'), -1), mk('down', t('Move down'), 1));
}

export function buildSettingsView() {
  const app = ctx.app;
  const A = () => ctx.app;

  // ---- statuses
  const statuses = listCard({
    title: t('Statuses'), key: 'statuses', height: 220,
    desc: t('Create, edit, reorder or delete statuses. «Closed» statuses exclude a task from the priority ranking. The score weight (1-10) lowers the score of the tasks in that status: 10 means no reduction.'),
    buttons: [
      btn(t('New status'), async () => {
        const saved = await showItemDialog({ title: t('New status'), initial: { Name: '', Color: '#3B82F6', IsClosed: false, Value: 10 }, showValue: true, showClosed: true,
          valueLabel: t('Score weight (1-10, 10 = no reduction) *'), valueMin: 1, valueMax: 10, valueInteger: true, onSave: (d) => A().addStatus(d.Name, d.Color, d.IsClosed, Math.trunc(d.Value)) });
        if (saved) { loadSettingsView(); ctx.refreshFilters(); ctx.toast(t('Status created')); }
      }, 'btn-primary'),
      btn(t('Edit'), async () => {
        const id = needSelection('statuses', t('a status')); if (!id) return;
        const st = A().getStatusById(id);
        const saved = await showItemDialog({ title: t('Edit status'), initial: { Name: st.name, Color: st.color, IsClosed: st.isClosed, Value: getStatusScoreValue(st.id, A().state.settings.statuses) }, showValue: true, showClosed: true,
          valueLabel: t('Score weight (1-10, 10 = no reduction) *'), valueMin: 1, valueMax: 10, valueInteger: true, onSave: (d) => A().updateStatus(id, d.Name, d.Color, d.IsClosed, Math.trunc(d.Value)) });
        if (saved) { loadSettingsView(); ctx.refreshAll(); ctx.toast(t('Status updated')); }
      }),
      btn(t('Delete'), async () => {
        const id = needSelection('statuses', t('a status')); if (!id) return;
        const st = A().getStatusById(id);
        const n = A().state.tasks.filter((x) => eqi(x.statusId, id)).length;
        const txt = n > 0 ? t('{0} tasks use this status: they will be moved automatically to another status.', n) : t('No task uses this status.');
        if (await showMessage({ title: t('Delete status «{0}»?', st.name), text: txt, yes: t('Delete'), no: t('Cancel'), danger: true, icon: 'warn' })) {
          const r = await A().removeStatus(id);
          loadSettingsView(); ctx.refreshAll();
          ctx.toast(r.Moved > 0 ? t('Status deleted · {0} tasks moved to «{1}»', r.Moved, r.TargetName) : t('Status deleted'));
        }
      }),
      moveButtons('statuses', t('a status'), (id, d) => A().moveStatus(id, d)),
    ],
  });

  // ---- priorities
  const priorities = listCard({
    title: t('Priority levels'), key: 'priorities', height: 170,
    desc: t('Name and numeric value: the lowest value counts as 0 and the highest as 100 in the score calculation.'),
    buttons: [
      btn(t('New level'), async () => {
        const max = Math.max(...A().state.settings.priorities.map((x) => Number(x.value)));
        const saved = await showItemDialog({ title: t('New priority level'), initial: { Name: '', Value: max + 1, Color: '#F97316' }, showValue: true, onSave: (d) => A().addPriorityLevel(d.Name, d.Value, d.Color) });
        if (saved) { loadSettingsView(); ctx.refreshAll(); ctx.toast(t('Level created')); }
      }, 'btn-primary'),
      btn(t('Edit'), async () => {
        const id = needSelection('priorities', t('a level')); if (!id) return;
        const p = A().getPriorityById(id);
        const saved = await showItemDialog({ title: t('Edit priority level'), initial: { Name: p.name, Value: p.value, Color: p.color }, showValue: true, onSave: (d) => A().updatePriorityLevel(id, d.Name, d.Value, d.Color) });
        if (saved) { loadSettingsView(); ctx.refreshAll(); ctx.toast(t('Level updated')); }
      }),
      btn(t('Delete'), async () => {
        const id = needSelection('priorities', t('a level')); if (!id) return;
        const p = A().getPriorityById(id);
        const n = A().state.tasks.filter((x) => eqi(x.priorityId, id)).length;
        const txt = n > 0 ? t('{0} tasks use this level: they will be moved to the nearest level.', n) : t('No task uses this level.');
        if (await showMessage({ title: t('Delete level «{0}»?', p.name), text: txt, yes: t('Delete'), no: t('Cancel'), danger: true, icon: 'warn' })) {
          const r = await A().removePriorityLevel(id);
          loadSettingsView(); ctx.refreshAll();
          ctx.toast(r.Moved > 0 ? t('Level deleted · {0} tasks moved to «{1}»', r.Moved, r.TargetName) : t('Level deleted'));
        }
      }),
    ],
  });

  // ---- the three simple name lists
  const nameList = ({ key, title, desc, newLabel, addTitle, editTitle, what, adder, updater, remover, mover, created, updated, deletedFn, usedFn, usesText, noneText, delTitle, extraMovedName }) => listCard({
    title, desc, key, height: 170,
    buttons: [
      btn(newLabel, async () => {
        const saved = await showItemDialog({ title: addTitle, initial: { Name: '', Color: '#6B7280', IsClosed: false }, showColor: false, maxName: 80, onSave: (d) => adder(d.Name) });
        if (saved) { loadSettingsView(); ctx.refreshFilters(); ctx.toast(created); }
      }, 'btn-primary'),
      btn(t('Edit'), async () => {
        const id = needSelection(key, what); if (!id) return;
        const cur = updater.get(id);
        const saved = await showItemDialog({ title: editTitle, initial: { Name: cur.name, Color: '#6B7280', IsClosed: false }, showColor: false, maxName: 80, onSave: (d) => updater.set(id, d.Name) });
        if (saved) { loadSettingsView(); ctx.refreshAll(); ctx.toast(updated); }
      }),
      btn(t('Delete'), async () => {
        const id = needSelection(key, what); if (!id) return;
        const cur = updater.get(id);
        const n = usedFn(cur.name);
        if (await showMessage({ title: delTitle(cur.name), text: n > 0 ? usesText(n) : noneText, yes: t('Delete'), no: t('Cancel'), danger: true, icon: 'warn' })) {
          const r = await remover(id);
          loadSettingsView(); ctx.refreshAll();
          ctx.toast(deletedFn(r));
        }
      }),
      moveButtons(key, what, mover),
    ],
  });
  const owners = nameList({
    key: 'referents', title: t('Owners'), desc: t('Create, edit, reorder or delete the people responsible for tasks.'), newLabel: t('New owner'), addTitle: t('New owner'), editTitle: t('Edit owner'), what: t('an owner'),
    adder: (n) => A().addReferent(n), updater: { get: (id) => A().getReferentById(id), set: (id, n) => A().updateReferent(id, n) }, remover: (id) => A().removeReferent(id), mover: (id, d) => A().moveReferent(id, d),
    created: t('Owner created'), updated: t('Owner updated'), usedFn: (name) => A().state.tasks.filter((x) => eqi(x.referent, name)).length,
    usesText: (n) => t('{0} tasks use this owner: they will be moved to another owner or left unassigned.', n), noneText: t('No task uses this owner.'), delTitle: (n) => t('Delete owner «{0}»?', n),
    deletedFn: (r) => (r.Moved > 0 ? t('Owner deleted · {0} tasks moved to «{1}»', r.Moved, r.TargetName ? r.TargetName : t('(no owner)')) : t('Owner deleted')),
  });
  const projects = nameList({
    key: 'projects', title: t('Projects'), desc: t('Create, edit, reorder or delete the projects tasks belong to. Deleting a project never deletes its tasks.'), newLabel: t('New project'), addTitle: t('New project'), editTitle: t('Edit project'), what: t('a project'),
    adder: (n) => A().addProject(n), updater: { get: (id) => A().getProjectById(id), set: (id, n) => A().updateProject(id, n) }, remover: (id) => A().removeProject(id), mover: (id, d) => A().moveProject(id, d),
    created: t('Project created'), updated: t('Project updated'), usedFn: (name) => A().state.tasks.filter((x) => eqi(x.project, name)).length,
    usesText: (n) => t('{0} tasks use this project: they will be kept and left without a project.', n), noneText: t('No task uses this project.'), delTitle: (n) => t('Delete project «{0}»?', n),
    deletedFn: (r) => (r.Moved > 0 ? t('Project deleted · {0} tasks left without a project', r.Moved) : t('Project deleted')),
  });
  const clients = nameList({
    key: 'clients', title: t('Clients'), desc: t('Create, edit, reorder or delete the clients tasks are done for. Deleting a client never deletes its tasks.'), newLabel: t('New client'), addTitle: t('New client'), editTitle: t('Edit client'), what: t('a client'),
    adder: (n) => A().addClient(n), updater: { get: (id) => A().getClientById(id), set: (id, n) => A().updateClient(id, n) }, remover: (id) => A().removeClient(id), mover: (id, d) => A().moveClient(id, d),
    created: t('Client created'), updated: t('Client updated'), usedFn: (name) => A().state.tasks.filter((x) => eqi(x.client, name)).length,
    usesText: (n) => t('{0} tasks use this client: they will be kept and left without a client.', n), noneText: t('No task uses this client.'), delTitle: (n) => t('Delete client «{0}»?', n),
    deletedFn: (r) => (r.Moved > 0 ? t('Client deleted · {0} tasks left without a client', r.Moved) : t('Client deleted')),
  });

  // ---- engine
  const sliderDefs = [['priority', t('Manual priority')], ['deadline', t('Due date proximity')], ['reminders', t('Reminders received')], ['age', t('Task age')]];
  els.sliders = sliderDefs.map(([k, label]) => {
    const input = h('input', { type: 'range', min: 0, max: 100, step: 1, id: uid(), attrs: { 'aria-label': label } });
    const val = h('span', { class: 'slider-val', text: '0%' });
    return { key: k, label, input, val };
  });
  els.weightSum = h('p', { class: 'muted', text: t('Total: {0}%', 100) });
  let weightTimer = null;
  let weightsBusy = false;
  const sliderValues = () => els.sliders.map((s) => Number(s.input.value));
  const updateWeightLabels = () => {
    for (const s of els.sliders) s.val.textContent = Math.trunc(Number(s.input.value)) + '%';
    els.weightSum.textContent = t('Total: {0}%', sliderValues().reduce((a, b) => a + Math.trunc(b), 0));
  };
  els.sliders.forEach((s, idx) => {
    s.input.addEventListener('input', () => {
      if (weightsBusy) return;
      weightsBusy = true;
      try { const nv = redistributeWeights(sliderValues(), idx, Number(s.input.value)); els.sliders.forEach((x, i) => { x.input.value = nv[i]; }); } finally { weightsBusy = false; }
      updateWeightLabels();
      clearTimeout(weightTimer);
      weightTimer = setTimeout(() => guarded(async () => {
        const v = sliderValues();
        await A().setScoringWeights(v[0], v[1], v[2], v[3]);
        ctx.toast(t('Weights updated: ranking recalculated'));
      }), 450);
    });
  });
  els.updateWeightLabels = updateWeightLabels;
  els.noDue = h('input', { type: 'text', id: uid(), inputMode: 'decimal', autocomplete: 'off' });
  els.ageCap = h('input', { type: 'text', id: uid(), inputMode: 'decimal', autocomplete: 'off' });
  els.urgent = h('input', { type: 'text', id: uid(), inputMode: 'decimal', autocomplete: 'off' });
  els.paramsError = h('p', { class: 'form-error', attrs: { role: 'alert', hidden: true } });
  const paramDefs = () => [
    { input: els.noDue, label: t('Due date score when missing'), min: 0, max: 100 },
    { input: els.ageCap, label: t('Age cap'), min: 1, max: 3650 },
    { input: els.urgent, label: t('Urgent threshold'), min: 1, max: 100 },
  ];
  const validateParams = () => {
    const errors = []; const values = [];
    for (const f of paramDefs()) {
      const v = parseNumber(f.input.value);
      const ok = Number.isFinite(v) && v >= f.min && v <= f.max;
      setInvalid(f.input, !ok);
      if (ok) values.push(v); else errors.push(t('{0}: enter a number between {1} and {2}.', f.label, f.min, f.max));
    }
    return { errors, values };
  };
  const showParamsError = () => { const v = validateParams(); els.paramsError.textContent = v.errors.join('\n'); els.paramsError.hidden = v.errors.length === 0; };
  for (const f of paramDefs()) f.input.addEventListener('input', () => {
    const v = parseNumber(f.input.value);
    if (Number.isFinite(v) && v >= f.min && v <= f.max) setInvalid(f.input, false);
    if (!els.paramsError.hidden) showParamsError();
  });
  const note = (label, input, text) => h('div', { class: 'field param' }, h('label', { class: 'field-label', text: label, attrs: { for: input.id } }), input, h('p', { class: 'muted small', text }));
  const engine = h('section', { class: 'card pad' },
    h('h3', { class: 'section-title', text: t('Prioritization engine') }),
    h('p', { class: 'muted', text: t('Score = Priority × weight + Due date × weight + Reminders × weight + Age × weight. Moving a slider rebalances the others: the total always stays 100%.') }),
    h('div', { class: 'sliders' }, els.sliders.map((s) => [h('label', { class: 'slider-label', text: s.label, attrs: { for: s.input.id } }), s.input, s.val])),
    els.weightSum,
    h('div', { class: 'params' },
      note(t('Due date score when missing *'), els.noDue, t('How much the due date counts for tasks that don\'t have one (0-100). With 40 they are neither penalized nor pushed up; with 0 they drop in the ranking, with 100 they rise as if they were due.')),
      note(t('Age cap (days) *'), els.ageCap, t('After how many open days the age factor reaches its maximum and stops growing. Example: with 90, a task open for 45 days scores 50/100, one open for 200 days scores 100/100.')),
      note(t('«Urgent» threshold (score) *'), els.urgent, t('Score (1-100) from which an open task is highlighted in amber and counted among the dashboard\'s «Urgent» tasks. With 70 only tasks very high in the ranking are urgent. Tasks with the highest priority level are always urgent too.'))),
    els.paramsError,
    h('div', { class: 'row-gap' },
      btn(t('Apply parameters'), async () => {
        els.paramsError.hidden = true;
        const v = validateParams();
        if (v.errors.length) { els.paramsError.textContent = v.errors.join('\n'); els.paramsError.hidden = false; return; }
        await A().setScoringParameters(v.values[0], v.values[1], v.values[2]);
        ctx.refreshAll(); ctx.toast(t('Parameters applied'));
      }, 'btn-primary'),
      btn(t('Restore defaults'), async () => {
        if (await showMessage({ title: t('Restore default parameters?'), text: t('Weights 35/35/20/10 and original calculation parameters.'), yes: t('Restore'), no: t('Cancel') })) {
          await A().resetScoringDefaults(); loadSettingsView(); ctx.refreshAll(); ctx.toast(t('Parameters restored'));
        }
      })));

  // ---- preferences
  els.language = h('select', { id: uid() });
  els.theme = h('select', { id: uid() });
  els.dateFormat = h('select', { id: uid() });
  els.weekStart = h('select', { id: uid() });
  els.prefix = h('input', { type: 'text', id: uid(), maxLength: 10, autocomplete: 'off', title: t('E.g. DEV generates DEV-1001, DEV-1002…') });
  els.userName = h('input', { type: 'text', id: uid(), maxLength: 80, autocomplete: 'off' });
  els.maxBackups = h('input', { type: 'text', id: uid(), maxLength: 3, inputMode: 'numeric', autocomplete: 'off' });
  els.prefError = h('p', { class: 'form-error', attrs: { role: 'alert', hidden: true } });
  const validatePrefs = () => {
    const errors = [];
    const mb = /^\s*[+-]?\d+\s*$/.test(els.maxBackups.value) ? Number(els.maxBackups.value) : NaN;
    const mbOk = Number.isInteger(mb) && mb >= 5 && mb <= 500;
    setInvalid(els.maxBackups, !mbOk); if (!mbOk) errors.push(t('Backups to keep must be a number between 5 and 500.'));
    const prefix = els.prefix.value.trim();
    const pOk = /^[A-Za-z0-9]{1,10}$/.test(prefix);
    setInvalid(els.prefix, !pOk); if (!pOk) errors.push(t('The code prefix must be 1-10 alphanumeric characters (A-Z, 0-9).'));
    const un = els.userName.value.trim();
    const uOk = un.length >= 1 && un.length <= 80;
    setInvalid(els.userName, !uOk); if (!uOk) errors.push(t('The name is required.'));
    const language = els.language.value; const theme = els.theme.value; const dateFormat = els.dateFormat.value;
    const lOk = language === 'en' || language === 'it'; const thOk = theme === 'dark' || theme === 'light'; const dOk = getDateFormats().includes(dateFormat);
    setInvalid(els.language, !lOk); setInvalid(els.theme, !thOk); setInvalid(els.dateFormat, !dOk);
    if (!lOk) errors.push(t('Invalid language.')); if (!thOk) errors.push(t('Invalid theme.')); if (!dOk) errors.push(t('Invalid date format.'));
    const weekStart = Number(els.weekStart.value);
    const wOk = Number.isInteger(weekStart) && weekStart >= 0 && weekStart <= 6;
    setInvalid(els.weekStart, !wOk); if (!wOk) errors.push(t('Invalid first day of the week.'));
    return { errors, maxBackups: mb, prefix, language, theme, dateFormat, weekStart };
  };
  const showPrefError = () => { const v = validatePrefs(); els.prefError.textContent = v.errors.join('\n'); els.prefError.hidden = v.errors.length === 0; };
  for (const c of [els.prefix, els.userName, els.maxBackups, els.language, els.theme, els.dateFormat, els.weekStart]) {
    c.addEventListener(c.tagName === 'SELECT' ? 'change' : 'input', () => {
      if (c === els.prefix && /^[A-Za-z0-9]{1,10}$/.test(c.value.trim())) setInvalid(c, false);
      if (c === els.userName && c.value.trim().length >= 1) setInvalid(c, false);
      if (c === els.maxBackups && /^\s*\d+\s*$/.test(c.value) && Number(c.value) >= 5 && Number(c.value) <= 500) setInvalid(c, false);
      if (c.tagName === 'SELECT') setInvalid(c, false);
      if (!els.prefError.hidden) showPrefError();
    });
  }
  els.openOnStartup = h('input', { type: 'checkbox', id: uid() });
  els.hideOnClose = h('input', { type: 'checkbox', id: uid() });
  els.loading = false;
  const saveStartup = () => guarded(async () => {
    if (els.loading) return;
    await A().setAppStartupPreferences(els.openOnStartup.checked, els.hideOnClose.checked);
    await ctx.applySystemPreferences({ withLogin: false });
    ctx.toast(t('Startup and background preferences saved'));
  });
  els.openOnStartup.addEventListener('change', saveStartup);
  els.hideOnClose.addEventListener('change', saveStartup);

  const prefs = h('section', { class: 'card pad' },
    h('h3', { class: 'section-title', text: t('Appearance and preferences') }),
    h('div', { class: 'pref-grid' },
      h('div', { class: 'field' }, h('label', { class: 'field-label', text: t('Language *'), attrs: { for: els.language.id } }), els.language),
      h('div', { class: 'field' }, h('label', { class: 'field-label', text: t('Theme *'), attrs: { for: els.theme.id } }), els.theme),
      h('div', { class: 'field' }, h('label', { class: 'field-label', text: t('Date format *'), attrs: { for: els.dateFormat.id } }), els.dateFormat),
      h('div', { class: 'field' }, h('label', { class: 'field-label', text: t('First day of the week *'), attrs: { for: els.weekStart.id } }), els.weekStart),
      h('div', { class: 'field' }, h('label', { class: 'field-label', text: t('Task code prefix *'), attrs: { for: els.prefix.id } }), els.prefix),
      h('div', { class: 'field' }, h('label', { class: 'field-label', text: t('My name (for «My tasks») *'), attrs: { for: els.userName.id } }), els.userName),
      h('div', { class: 'field' }, h('label', { class: 'field-label', text: t('Automatic backups to keep *'), attrs: { for: els.maxBackups.id } }), els.maxBackups)),
    els.prefError,
    btn(t('Save preferences'), async () => {
      els.prefError.hidden = true;
      const v = validatePrefs();
      if (v.errors.length) { els.prefError.textContent = v.errors.join('\n'); els.prefError.hidden = false; return; }
      const langChanged = v.language !== A().state.settings.language;
      await A().setAppPreferences({ theme: v.theme, dateFormat: v.dateFormat, codePrefix: v.prefix, userName: els.userName.value, maxBackups: v.maxBackups, language: v.language, weekStart: v.weekStart, openOnStartup: els.openOnStartup.checked, hideOnClose: els.hideOnClose.checked });
      await ctx.afterPreferences(langChanged);
    }, 'btn-primary'),
    h('button', { class: 'link-btn block', type: 'button', text: t('Developed by Manuel Tonello · txnello.com'), on: { click: () => guarded(() => ctx.api.system.openExternal('https://www.txnello.com/')) } }));

  const startup = h('section', { class: 'card pad' },
    h('h3', { class: 'section-title', text: t('Startup and background') }),
    h('label', { class: 'check' }, els.openOnStartup, h('span', { text: ctx.info.platform === 'win32' ? t('Open NEXORA automatically when I sign in to Windows') : t('Open NEXORA automatically when I sign in') })),
    h('p', { class: 'muted small indent', text: ctx.info.platform === 'win32' ? t('NEXORA appears in Windows Startup apps and can also be disabled from Task Manager.') : t('NEXORA is registered as a login item of your system and can be disabled from its startup settings.') }),
    h('label', { class: 'check' }, els.hideOnClose, h('span', { text: ctx.info.platform === 'win32' ? t('Hide to the notification area when I close the window') : t('Hide to the tray when I close the window') })),
    h('p', { class: 'muted small indent', text: ctx.info.platform === 'win32' ? t('NEXORA keeps running in the background. Use its notification-area icon to open or exit.') : t('NEXORA keeps running in the background. Use its tray icon to open or exit.') }),
    h('p', { class: 'muted small indent', text: t('These settings are saved immediately.') }));

  // ---- project folders: retention period (days after the task is completed). Whole number >= 1, or "no limit" (a warning is shown)
  els.retention = h('input', { type: 'text', id: uid(), maxLength: 6, inputMode: 'numeric', autocomplete: 'off' });
  els.retentionNoLimit = h('input', { type: 'checkbox', id: uid() });
  els.retentionWarn = h('p', { class: 'form-error', attrs: { role: 'alert', hidden: true }, text: t('Warning: with no limit the project folders of completed tasks are never deleted automatically and can fill up your disk.') });
  els.retentionError = h('p', { class: 'form-error', attrs: { role: 'alert', hidden: true } });
  const syncRetentionUi = () => { els.retention.disabled = els.retentionNoLimit.checked; els.retentionWarn.hidden = !els.retentionNoLimit.checked; };
  els.syncRetentionUi = syncRetentionUi;
  els.retentionNoLimit.addEventListener('change', () => guarded(async () => {
    if (els.retentionNoLimit.checked) {
      const keep = await showMessage({ title: t('Keep project folders forever?'), text: t('The project folders of completed tasks will never be deleted automatically. Over time they can fill up your disk.'), yes: t('Keep forever'), no: t('Cancel'), danger: true, icon: 'warn' });
      if (!keep) els.retentionNoLimit.checked = false;
    }
    syncRetentionUi();
  }));
  els.retention.addEventListener('input', () => { if (parseRetentionInput(els.retention.value) !== null) { setInvalid(els.retention, false); els.retentionError.hidden = true; } });
  const projectFolders = h('section', { class: 'card pad proj-card' },
    h('h3', { class: 'section-title', text: t('Project folders') }),
    h('p', { class: 'muted small', text: t('A task can have its own folder for its files, created from the task. Folders are kept inside the data folder.') }),
    h('div', { class: 'field retention-field' }, h('label', { class: 'field-label', text: t('Retention period after completion (days) *'), attrs: { for: els.retention.id } }), els.retention),
    h('label', { class: 'check' }, els.retentionNoLimit, h('span', { text: t('No limit: never delete project folders automatically') })),
    els.retentionWarn, els.retentionError,
    h('p', { class: 'muted small', text: t('A project folder is deleted this many days after its task is completed. Deleting a task deletes its folder too.') }),
    btn(t('Save'), async () => {
      els.retentionError.hidden = true;
      let days = null;
      if (!els.retentionNoLimit.checked) {
        days = parseRetentionInput(els.retention.value);
        if (days === null) { setInvalid(els.retention, true); els.retentionError.textContent = t('The retention period must be a whole number of days, 1 or more.'); els.retentionError.hidden = false; return; }
      }
      await A().setProjectFolderRetention(days);
      ctx.refreshTasks(); ctx.toast(t('Project folder retention saved'));
    }, 'btn-primary'));

  // ---- backups
  els.dataPath = h('p', { class: 'muted wrap', });
  els.moveData = h('input', { type: 'checkbox', id: uid(), checked: true });
  const backups = listBox('backup', { height: 200 });
  els.backups = backups;
  const backupButtons = [
    btn(t('Create backup now'), async () => {
      await A().newSnapshot('manual'); await A().removeOldSnapshots(A().state.settings.maxBackups);
      await loadBackupList(); ctx.toast(t('Backup created'));
    }, 'btn-primary'),
    btn(t('Restore selected'), async () => {
      const id = sel.backup;
      if (!id) { ctx.toast(t('Select a backup from the list'), true); return; }
      const it = els.backupItems.find((x) => x.id === id);
      if (await showMessage({ title: t('Restore this backup?'), text: t('The current data will be replaced with the data of the backup from {0}. A backup of the current state is created before restoring.', it.when), yes: t('Restore'), no: t('Cancel'), danger: true, icon: 'warn' })) {
        await A().restoreBackup(it.path); await ctx.afterRestore(); ctx.toast(t('Backup restored'));
      }
    }),
    btn(t('Export backup…'), async () => {
      const r = await ctx.api.system.exportBackup({ title: t('Export full backup'), filter: t('NEXORA backup (*.zip)|*.zip').split('|')[0] });
      if (r) ctx.toast(t('Backup exported: {0}', r.name));
    }),
    btn(t('Import backup…'), async () => {
      const r = await ctx.api.system.importBackup({ title: t('Import full backup'), filter: t('NEXORA backup (*.zip)|*.zip').split('|')[0] });
      if (!r) return;
      if (await showMessage({ title: t('Import this backup?'), text: t('The current data will be replaced with the data of the file «{0}». A backup of the current state is created before importing.', r.name), yes: t('Import'), no: t('Cancel'), danger: true, icon: 'warn' })) {
        await A().restoreBackup(r.path); await ctx.afterRestore(); ctx.toast(t('Backup imported'));
      }
    }),
    btn(t('Change data folder…'), () => chooseDataFolder()),
    h('button', { class: 'btn btn-ghost', type: 'button', text: t('Open data folder'), on: { click: () => guarded(() => ctx.api.system.openDataFolder()) } }),
  ];
  const data = h('section', { class: 'card pad set-card backups' },
    h('div', { class: 'set-main' },
      h('h3', { class: 'section-title', text: t('Backups and data') }),
      els.dataPath,
      h('label', { class: 'check' }, els.moveData, h('span', { text: t('Copy current data to a new empty folder (keep the original as a safety copy)') })),
      h('p', { class: 'muted small', text: t('Cloud sync does not coordinate simultaneous edits. Close NEXORA on other devices before using this folder.') }),
      backups,
      h('p', { class: 'muted small', text: t('An automatic backup is created every day and before delicate operations (deletions, imports). Manual backups are never deleted.') })),
    h('div', { class: 'set-buttons wide' }, backupButtons));

  return h('div', { class: 'settings-stack' }, statuses, priorities, clients, projects, owners, engine, prefs, startup, ...(ctx.api.kind === 'electron' ? [projectFolders] : []), data);
}

export async function loadBackupList() {
  const items = (await ctx.app.getSnapshots()).map((b) => ({
    id: b.path, path: b.path, when: fmtPattern(b.date, 'dd/MM/yyyy HH:mm:ss', getLanguage()), reason: getBackupReasonLabel(b.reason), size: `${b.sizeKB} KB`,
  }));
  els.backupItems = items;
  fillList(els.backups, 'backup', items, (it) => [h('span', { class: 'bk-when', text: it.when }), h('span', { class: 'muted li-name', text: it.reason }), h('span', { class: 'muted small li-kind', text: it.size })]);
}

export function loadSettingsView() {
  const A = ctx.app; const s = A.state.settings;
  fillList(els.statuses, 'statuses', s.statuses.map((x) => ({ id: x.id, name: x.name, color: x.color, kind: x.isClosed ? t('closed') : `${t('open')} · ${getStatusScoreValue(x.id, s.statuses)}/10` })), (it) => dotName(it, it.kind));
  fillList(els.priorities, 'priorities', psSort(s.priorities, (a, b) => compareValues(Number(a.value), Number(b.value))).map((x) => ({ id: x.id, name: x.name, color: x.color, kind: t('value {0}', x.value) })), (it) => dotName(it, it.kind));
  fillList(els.referents, 'referents', s.referents.map((x) => ({ id: x.id, name: x.name })), iconName('mine'));
  fillList(els.projects, 'projects', s.projects.map((x) => ({ id: x.id, name: x.name })), iconName('byproject'));
  fillList(els.clients, 'clients', s.clients.map((x) => ({ id: x.id, name: x.name })), iconName('byclient'));
  const w = s.scoring.weights;
  [w.priority, w.deadline, w.reminders, w.age].forEach((v, i) => { els.sliders[i].input.value = v; });
  els.updateWeightLabels();
  els.noDue.value = String(Number(s.scoring.noDueScore)); els.ageCap.value = String(Number(s.scoring.ageCapDays)); els.urgent.value = String(Number(s.scoring.urgentThreshold));
  els.loading = true;
  try { els.openOnStartup.checked = !!s.openOnStartup; els.hideOnClose.checked = !!s.hideOnClose; } finally { els.loading = false; }
  const fill = (select, items, current) => { clear(select); for (const [v, n] of items) select.append(h('option', { value: v, text: n, selected: v === current })); };
  fill(els.language, [['en', 'English'], ['it', 'Italiano']], s.language);
  fill(els.theme, [['dark', t('Dark')], ['light', t('Light')]], s.theme);
  const now = new Date();
  fill(els.dateFormat, getDateFormats().map((f) => [f, `${f}   (${formatDatePattern(now, f, getLanguage())})`]), s.dateFormat);
  // Sunday first, like the Intl week; 2023-01-01 is a Sunday
  fill(els.weekStart, [0, 1, 2, 3, 4, 5, 6].map((d) => { const n = new Intl.DateTimeFormat(getLanguage(), { weekday: 'long' }).format(new Date(2023, 0, 1 + d)); return [String(d), n.charAt(0).toUpperCase() + n.slice(1)]; }), String(Number.isInteger(s.weekStart) ? s.weekStart : 0));
  if (els.retention) { // the card exists only in the desktop application
    const days = s.projectFolderRetentionDays;
    els.retentionNoLimit.checked = days === null; els.retention.value = days === null ? '' : String(days ?? DEFAULT_RETENTION_DAYS);
    setInvalid(els.retention, false); els.retentionError.hidden = true; els.syncRetentionUi();
  }
  els.prefix.value = s.codePrefix; els.userName.value = s.userName; els.maxBackups.value = String(s.maxBackups);
  els.dataPath.textContent = t('Data folder: {0}   ·   tasks.json · settings.json · history.json', ctx.info.dataPath);
  for (const e of [els.prefError, els.paramsError]) e.hidden = true;
  loadBackupList().catch((e) => ctx.api.system.log(errorText(e), 'WARN'));
}

/** Invoke-ChooseDataFolder */
export async function chooseDataFolder() {
  const target = await ctx.api.system.chooseFolder({ title: t('Choose a folder for NEXORA data') });
  if (!target) return;
  let mode;
  const same = (a, b) => (ctx.info.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
  if (same(target.replace(/[\\/]+$/, ''), ctx.info.dataPath.replace(/[\\/]+$/, ''))) return;
  if (await ctx.api.store.hasData(target)) {
    mode = await showDataFolderChoice(target);
    if (mode === 'Cancel') return;
  } else mode = els.moveData.checked ? 'Overwrite' : 'Keep';
  const previousLanguage = getLanguage();
  const ok = await ctx.app.switchDataDirectory(target, mode);
  if (!ok) return;
  ctx.info.dataPath = (await ctx.api.system.getInfo()).dataPath;
  await ctx.afterSwitch(previousLanguage);
  ctx.toast(t('Data folder changed to: {0}', ctx.info.dataPath));
}
