// today.js - the "Today's to-dos" page (and its Archived list).
import { t } from '../core/i18n.js';
import { formatAppDate } from '../core/config.js';
import { parseDateValue } from '../core/utils.js';
import { syncTodayItems } from '../core/tasks.js';
import { h, icon, clear } from './dom.js';
import { ctx } from './ctx.js';
import { showMessage, guarded, uid, showUiError } from './common.js';
import { showTodoPicker, startInlineEdit, makeReorderable, reorderButtons } from './taskdialog.js';

const S = { mode: 'today' };
const els = {};

export function buildTodayView() {
  els.input = h('input', { type: 'text', id: uid(), maxLength: 200, autocomplete: 'off', placeholder: t('Add a to-do for today and press Enter…'), attrs: { 'aria-label': t('Add a to-do for today and press Enter…') } });
  els.add = h('button', { class: 'btn btn-primary', type: 'button', attrs: { title: t('Add the to-do') } }, icon('plus', 16), h('span', { text: t('Add') }));
  els.fromTasks = h('button', { class: 'btn', type: 'button', attrs: { title: t('Pick to-dos from your tasks') } }, icon('all', 16), h('span', { text: t('Add from tasks…') }));
  els.archiveLabel = h('span', { text: t('Archived') });
  els.archive = h('button', { class: 'btn', type: 'button', attrs: { title: t('Show the archived to-dos') } }, icon('archive', 16), els.archiveLabel);
  els.bar = h('div', { class: 'today-bar' }, h('div', { class: 'today-input' }, els.input), els.add, els.fromTasks, els.archive);

  els.restoreAll = h('button', { class: 'btn', type: 'button', attrs: { title: t('Move every archived to-do back to Today') } }, icon('restore', 16), h('span', { text: t('Restore all') }));
  els.deleteAll = h('button', { class: 'btn', type: 'button', attrs: { title: t('Permanently delete every archived to-do') } }, h('span', { class: 'danger-text' }, icon('trash', 16)), h('span', { text: t('Delete all') }));
  els.back = h('button', { class: 'btn', type: 'button', attrs: { title: t('Back to today\'s to-dos') } }, icon('back', 16), h('span', { text: t('Back to today') }));
  els.archiveBar = h('div', { class: 'today-bar archive-bar', hidden: true }, els.back, h('span', { class: 'grow' }), els.restoreAll, els.deleteAll);

  els.list = h('div', { class: 'today-list' });
  els.emptyTitle = h('div', { class: 'empty-title' });
  els.emptyText = h('p', { class: 'muted empty-text' });
  els.empty = h('div', { class: 'empty', hidden: true }, h('span', { class: 'empty-icon' }, icon('inbox', 40)), els.emptyTitle, els.emptyText);
  els.card = h('div', { class: 'card today-card' }, els.list, els.empty);

  const addFromInput = async () => {
    const text = els.input.value.trim();
    if (text === '') return;
    await ctx.app.addTodayItem(text);
    els.input.value = '';
    refreshToday();
  };
  els.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); guarded(addFromInput); } });
  els.add.addEventListener('click', async () => { await guarded(addFromInput); els.input.focus(); });
  els.fromTasks.addEventListener('click', () => guarded(async () => {
    const picked = await showTodoPicker();
    if (!picked || picked.length === 0) return;
    const count = await ctx.app.addTodayLinkedItems(picked);
    refreshToday(); ctx.toast(t('{0} to-dos added to today', count));
  }));
  els.archive.addEventListener('click', () => { S.mode = 'archived'; refreshToday(); });
  els.back.addEventListener('click', () => { S.mode = 'today'; refreshToday(); });
  els.restoreAll.addEventListener('click', () => guarded(async () => {
    const n = await ctx.app.restoreTodayItems();
    S.mode = 'today'; refreshToday(); ctx.toast(t('{0} to-dos restored to today', n));
  }));
  els.deleteAll.addEventListener('click', () => guarded(async () => {
    const count = ctx.app.getTodayItems('archived').length;
    if (count === 0) return;
    if (!await showMessage({ title: t('Delete {0} archived to-dos?', count), text: t('They are deleted for good. A to-do that comes from a task stays in that task.'), yes: t('Delete'), no: t('Cancel'), danger: true, icon: 'warn' })) return;
    await ctx.app.removeArchivedTodayItems();
    refreshToday(); ctx.toast(t('{0} to-dos deleted', count));
  }));

  return h('section', { class: 'view view-today', id: 'view-today', hidden: true }, els.bar, els.archiveBar, els.card);
}

export function resetTodayMode() { S.mode = 'today'; }

const iconBtn = (name, tip, danger = false) => h('button', { class: 'btn-ghost icon-btn' + (danger ? ' danger-text' : ''), type: 'button', attrs: { title: tip, 'aria-label': tip } }, icon(name, 16));

export async function refreshToday() {
  const app = ctx.app; const s = app.state.settings;
  syncTodayItems(app.state); // keep the linked items consistent with the tasks (Sync-TodayItems)
  const archived = S.mode === 'archived';
  const items = app.getTodayItems(archived ? 'archived' : 'today');
  const archivedCount = app.getTodayItems('archived').length;
  els.bar.hidden = archived; els.archiveBar.hidden = !archived;
  els.archiveLabel.textContent = archivedCount > 0 ? t('Archived ({0})', archivedCount) : t('Archived');
  els.restoreAll.disabled = items.length === 0; els.deleteAll.disabled = items.length === 0;
  let title; let subtitle;
  if (archived) { title = t('Archived to-dos'); subtitle = t('Not finished by midnight. Restore them to today or delete them.'); }
  else {
    const doneCount = items.filter((x) => x.Done).length;
    title = t("Today's to-dos");
    subtitle = `${formatAppDate(app.now(), s)} · ${t('{0} to do, {1} done', items.length - doneCount, doneCount)}`;
  }
  ctx.setHeader(title, subtitle);

  clear(els.list);
  const ids = items.map((r) => String(r.Item.id));
  const neighbours = (id) => { const i = ids.indexOf(id); return { prev: i > 0 ? ids[i - 1] : null, next: i >= 0 && i < ids.length - 1 ? ids[i + 1] : null }; };
  const move = (from, to) => guarded(async () => { await app.moveTodayItem(from, to); refreshToday(); });
  for (const r of items) {
    const id = String(r.Item.id);
    const row = h('div', { class: 'today-row' });
    const label = h('span', { class: 'todo-text' + (!archived && r.Done ? ' done' : ''), text: r.Text, attrs: !archived ? { title: t('Double-click to edit') } : {} });
    const sub = [];
    if (r.Linked) sub.push(`${r.Task.code} · ${r.Task.title}`);
    if (archived) { const at = parseDateValue(r.Item.archivedAt); if (at) sub.push(t('archived on {0}', formatAppDate(at, s))); }
    const text = h('div', { class: 'today-text' }, label, sub.length ? h('div', { class: 'muted tiny ellipsis', text: sub.join('  ·  ') }) : null);
    if (archived) {
      const restore = iconBtn('restore', t('Restore to today')); const del = iconBtn('trash', t('Delete permanently'), true);
      restore.addEventListener('click', () => guarded(async () => { await app.restoreTodayItems([id]); refreshToday(); }));
      del.addEventListener('click', () => guarded(async () => { await app.removeArchivedTodayItems([id]); refreshToday(); }));
      row.append(text, restore, del);
    } else {
      const grip = h('button', { class: 'grip btn-ghost', type: 'button', attrs: { title: t('Drag to reorder'), 'aria-label': t('Drag to reorder') } }, icon('grip', 14));
      const check = h('input', { type: 'checkbox', checked: r.Done, attrs: { 'aria-label': r.Text } });
      const edit = iconBtn('edit', t('Double-click to edit')); edit.classList.add('touch-only');
      const rem = iconBtn('x', r.Linked ? t('Remove from today (the to-do stays in its task)') : t('Delete'));
      const doEdit = () => startInlineEdit(label, id, (i, txt) => app.setTodayItemText(i, txt), refreshToday);
      label.addEventListener('dblclick', doEdit); edit.addEventListener('click', doEdit);
      check.addEventListener('change', async () => { try { await app.setTodayItemDone(id, check.checked); } catch (e) { await showUiError(e); } finally { refreshToday(); } });
      rem.addEventListener('click', () => guarded(async () => { await app.removeTodayItem(id); refreshToday(); }));
      row.append(grip, check, text, ...reorderButtons({ id, neighbours: () => neighbours(id), onMove: move }), edit, rem);
      makeReorderable({ row, grip, id, kind: 'today-todo', onMove: move, neighbours: () => neighbours(id) });
    }
    els.list.append(row);
  }
  els.empty.hidden = items.length !== 0;
  els.list.hidden = items.length === 0;
  if (archived) { els.emptyTitle.textContent = t('No archived to-dos'); els.emptyText.textContent = t('To-dos you did not finish by midnight will show up here.'); }
  else { els.emptyTitle.textContent = t('Nothing to do today'); els.emptyText.textContent = t('Add a to-do above or pick some from your tasks. At midnight the unfinished ones move to Archived and the completed ones disappear.'); }
}
