// common.js - modal dialog infrastructure and the small dialogs shared by the whole UI (message, item, folder choice, about).
import { t } from '../core/i18n.js';
import { getColorPalette } from '../core/config.js';
import { testHexColor } from '../core/utils.js';
import { h, icon, append, clear } from './dom.js';
import { ctx } from './ctx.js';

// ------------------------------------------------------------------ Modal infrastructure (native <dialog>: focus trap, Esc, inert page)

/**
 * Opens a modal. `content` = array of nodes. Returns { dlg, close(value), done: Promise }.
 * Esc calls `onEsc(api)` (default: close with undefined). The backdrop does not close the dialog (as in the WPF version).
 */
export function modal({ cls = '', content = [], onEsc = null, label = '' }) {
  const dlg = h('dialog', { class: 'dlg ' + cls, attrs: { 'aria-label': label || null } });
  append(dlg, content);
  let closed = false;
  let resolve;
  const done = new Promise((r) => { resolve = r; });
  const api = {
    dlg, done,
    close(value) {
      if (closed) return;
      closed = true;
      try { dlg.close(); } catch { /* not open */ }
      dlg.remove();
      resolve(value);
    },
  };
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); if (onEsc) onEsc(api); else api.close(undefined); });
  document.body.append(dlg);
  dlg.showModal();
  return api;
}

export function field(label, control, extra = {}) {
  return h('div', { class: 'field ' + (extra.cls || '') }, label ? h('label', { class: 'field-label', text: label, attrs: { for: control.id || null } }) : null, control, extra.after);
}

export function setInvalid(el, bad) {
  if (!el) return;
  el.classList.toggle('invalid', !!bad);
  if (bad) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
}

/** Wildcard match like PowerShell -like with a single '*'. */
export function likeText(text, pattern) {
  const re = new RegExp('^' + pattern.split('*').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 's');
  return re.test(text);
}

let nextId = 1;
export const uid = (p = 'f') => p + (nextId++);

export function errorText(e) { return e && e.message ? e.message : String(e); }

/** Show-UiError: an unexpected failure is reported in a dialog. */
export async function showUiError(e) {
  try { ctx.api?.system?.log?.(errorText(e), 'ERROR'); } catch { /* ignore */ }
  if (ctx.info?.test) { (window.__nxErrors = window.__nxErrors || []).push(errorText(e)); }
  await showMessage({ title: t('Operation failed'), text: errorText(e), icon: 'error' });
}

/** Runs an async UI action, reporting failures; returns undefined on failure. */
export async function guarded(fn) {
  try { return await fn(); } catch (e) { await showUiError(e); return undefined; }
}

// ------------------------------------------------------------------ Message / confirmation

/**
 * Show-Message. Yes is on the LEFT, No on the right; Enter = Yes, Esc = No (a deliberate difference from the XAML dialog, see DECISIONS).
 * Returns a Promise<boolean> (true = confirmed).
 */
export function showMessage({ title, text = '', yes = 'OK', no = '', danger = false, icon: kind = 'info' }) {
  const iconName = kind === 'error' ? 'error' : kind === 'warn' ? 'alert' : kind === 'ok' ? 'check' : 'info';
  const yesBtn = h('button', { class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary'), text: yes, attrs: { type: 'button', autofocus: true, 'data-role': 'yes' } });
  const noBtn = no ? h('button', { class: 'btn', text: no, attrs: { type: 'button', 'data-role': 'no' } }) : null;
  const m = modal({
    cls: 'dlg-message', label: title,
    onEsc: (api) => api.close(false),
    content: [h('div', { class: 'dlg-body' },
      h('div', { class: 'msg-head' },
        h('span', { class: 'msg-icon msg-' + kind }, icon(iconName, 22)),
        h('div', { class: 'msg-text' }, h('h2', { class: 'msg-title', text: title }), text ? h('p', { class: 'msg-desc muted', text }) : null)),
      h('div', { class: 'dlg-actions yesno' }, yesBtn, noBtn))],
  });
  yesBtn.addEventListener('click', () => m.close(true));
  if (noBtn) noBtn.addEventListener('click', () => m.close(false));
  m.dlg.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.defaultPrevented && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); m.close(true); }
  });
  return m.done.then((v) => !!v);
}

// ------------------------------------------------------------------ Status / priority / owner / client / project dialog

/**
 * Show-ItemDialog. onSave(data) may throw (the message is shown in the dialog). Returns Promise<boolean saved>.
 * data = { Name, Color, Value, IsClosed }
 */
export function showItemDialog({ title, initial, showValue = false, showClosed = false, showColor = true, maxName = 40, hint = '', cancelLabel = '',
  valueLabel = '', valueMin = null, valueMax = null, valueInteger = false, onSave }) {
  const name = h('input', { type: 'text', id: uid(), maxLength: maxName, value: String(initial.Name ?? ''), autocomplete: 'off', spellcheck: false });
  const value = h('input', { type: 'text', id: uid(), maxLength: 8, inputMode: 'decimal', value: showValue ? String(Number(initial.Value)) : '', autocomplete: 'off' });
  const color = h('input', { type: 'text', id: uid(), maxLength: 7, class: 'mono', value: String(initial.Color ?? ''), autocomplete: 'off', spellcheck: false });
  const preview = h('span', { class: 'color-preview', attrs: { 'aria-hidden': 'true' } });
  const setPreview = () => preview.style.setProperty('--c', testHexColor(color.value) ? color.value : '#6B7280');
  setPreview();
  const closed = h('input', { type: 'checkbox', id: uid(), checked: !!initial.IsClosed });
  const error = h('p', { class: 'form-error', attrs: { role: 'alert', hidden: true } });
  const palette = h('div', { class: 'palette' }, getColorPalette().map((c) => h('button', {
    class: 'swatch', type: 'button', vars: { '--c': c }, attrs: { title: c, 'aria-label': c },
    on: { click: () => { color.value = c; color.dispatchEvent(new Event('input')); } },
  })));
  const cancel = h('button', { class: 'btn', type: 'button', text: cancelLabel || t('Cancel') });
  const save = h('button', { class: 'btn btn-primary', type: 'button', text: t('Save') });

  color.addEventListener('input', () => { setPreview(); if (testHexColor(color.value)) setInvalid(color, false); });
  name.addEventListener('input', () => { if (name.value.trim() !== '') setInvalid(name, false); });
  value.addEventListener('input', () => { if (Number.isFinite(parseNumber(value.value))) setInvalid(value, false); });

  const m = modal({
    cls: 'dlg-item', label: title,
    content: [h('div', { class: 'dlg-body' },
      h('h2', { class: 'dlg-title', text: title }),
      hint ? h('p', { class: 'muted dlg-hint', text: hint }) : null,
      field(t('Name *'), name),
      showValue ? field(valueLabel || t('Numeric value (higher = more important) *'), value) : null,
      showColor ? h('div', { class: 'field' }, h('span', { class: 'field-label', text: t('Color *') }), palette,
        h('div', { class: 'color-row' }, preview, color)) : null,
      showClosed ? h('label', { class: 'check' }, closed, h('span', { text: t('Closed status (excluded from the priority ranking)') })) : null,
      error,
      h('div', { class: 'dlg-actions' }, cancel, save))],
  });
  cancel.addEventListener('click', () => m.close(false));
  save.addEventListener('click', async () => {
    for (const f of [name, value, color]) setInvalid(f, false);
    error.hidden = true;
    try {
      const data = { Name: name.value.trim(), Color: color.value.trim(), Value: 0, IsClosed: closed.checked };
      if (data.Name === '') { setInvalid(name, true); throw new Error(t('The name is required.')); }
      if (showColor && !testHexColor(data.Color)) { setInvalid(color, true); throw new Error(t('The color must be in #RRGGBB format (e.g. #3B82F6).')); }
      if (showValue) {
        const v = parseNumber(value.value);
        if (!Number.isFinite(v)) { setInvalid(value, true); throw new Error(t('The numeric value is not valid.')); }
        if (valueMin !== null && (v < valueMin || v > valueMax || (valueInteger && v !== Math.floor(v)))) {
          setInvalid(value, true); throw new Error(t('The value must be a whole number between {0} and {1}.', valueMin, valueMax));
        }
        data.Value = v;
      }
      await onSave(data);
      m.close(true);
    } catch (e) {
      const msg = errorText(e);
      for (const pattern of ['A status named "{0}" already exists.', 'A priority level named "{0}" already exists.', 'An owner named "{0}" already exists.', 'A project named "{0}" already exists.', 'A client named "{0}" already exists.']) {
        if (likeText(msg, t(pattern, '*'))) { setInvalid(name, true); break; }
      }
      error.textContent = msg; error.hidden = false;
    }
  });
  m.dlg.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement && e.target.type === 'text') { e.preventDefault(); save.click(); } });
  queueMicrotask(() => { name.focus(); name.select(); });
  return m.done.then((v) => !!v);
}

/** [double]::TryParse(text.Trim().Replace(',', '.'), Float, Invariant) */
export function parseNumber(text) {
  const s = String(text).trim().replace(',', '.');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return NaN;
  return Number(s);
}

// ------------------------------------------------------------------ Data folder choice

/** Show-DataFolderChoice -> 'Overwrite' | 'Keep' | 'Merge' | 'Cancel' */
export function showDataFolderChoice(path) {
  const mk = (label, tip, cls, result) => h('button', { class: 'btn choice ' + cls, type: 'button', text: label, attrs: { title: tip }, dataset: { result } });
  const buttons = [
    mk(t('Change and overwrite'), t('Replace the destination data with the current data; keep a safety copy of the destination.'), 'btn-danger', 'Overwrite'),
    mk(t('Change without overwriting'), t('Switch to the destination data unchanged and leave the current folder untouched.'), '', 'Keep'),
    mk(t('Merge'), t('Combine tasks, statuses, priorities, owners and history from both folders.'), '', 'Merge'),
    mk(t('Cancel'), '', '', 'Cancel'),
  ];
  const m = modal({
    cls: 'dlg-choice', label: t('Data folder contains existing data'), onEsc: (api) => api.close('Cancel'),
    content: [h('div', { class: 'dlg-body' },
      h('h2', { class: 'dlg-title', text: t('Data folder contains existing data') }),
      h('p', { class: 'muted', text: t('The destination folder contains NEXORA data. Choose how to switch. Overwrite creates a safety copy first; merge keeps tasks, statuses, priorities, owners and history from both folders.') }),
      h('p', { class: 'path-strong', text: path }),
      h('div', { class: 'choice-list' }, buttons))],
  });
  for (const b of buttons) b.addEventListener('click', () => m.close(b.dataset.result));
  return m.done.then((v) => v || 'Cancel');
}

// ------------------------------------------------------------------ Donate button (gradient + animated beam)

export function donateButton({ compact = false, id = '' } = {}) {
  return h('button', { class: 'donate' + (compact ? ' donate-compact' : ''), type: 'button', id: id || null, attrs: { title: t('Support NEXORA with a donation'), 'aria-label': t('Support NEXORA') },
    on: { click: () => guarded(() => ctx.api.system.openDonate()) } },
  h('span', { class: 'donate-beam', attrs: { 'aria-hidden': 'true' } }),
  h('span', { class: 'donate-heart', text: '♥', attrs: { 'aria-hidden': 'true' } }),
  h('span', { class: 'donate-label', text: t('Support NEXORA') }));
}

// ------------------------------------------------------------------ About

export function showAbout() {
  const dark = document.documentElement.dataset.theme !== 'light';
  const dataText = h('span', { class: 'mono wrap', text: ctx.info.dataPath });
  const changeBtn = h('button', { class: 'btn', type: 'button', text: t('Change folder…') });
  const openBtn = h('button', { class: 'btn', type: 'button', text: t('Open data folder') });
  const close = h('button', { class: 'btn btn-primary', type: 'button', text: t('Close'), autofocus: true });
  const site = h('button', { class: 'link-btn', type: 'button', text: t('Developed by Manuel Tonello · txnello.com') });
  const m = modal({
    cls: 'dlg-about', label: t('About NEXORA'),
    content: [h('div', { class: 'dlg-body' },
      h('img', { class: 'about-logo', src: dark ? 'assets/branding/nexora-logo-white.png' : 'assets/branding/nexora-logo.png', alt: 'NEXORA' }),
      h('p', { class: 'muted about-version', text: t('Version {0}', ctx.info.version) }),
      h('h2', { class: 'about-tag', text: t('Intelligent task management system') }),
      h('p', { class: 'muted', text: t('NEXORA automatically calculates which tasks deserve your attention first, based on priority, due date, reminders and age. All your data stays on this computer.') }),
      donateButton(),
      h('div', { class: 'card about-data' }, h('div', { class: 'field-label', text: t('Data folder') }), dataText, changeBtn),
      h('p', { class: 'muted small', text: t('© {0} Manuel Tonello. All rights reserved.', new Date().getFullYear()) }),
      site,
      h('div', { class: 'dlg-actions' }, openBtn, close))],
  });
  close.addEventListener('click', () => m.close());
  site.addEventListener('click', () => guarded(() => ctx.api.system.openExternal('https://www.txnello.com/')));
  openBtn.addEventListener('click', () => guarded(() => ctx.api.system.openDataFolder()));
  changeBtn.addEventListener('click', async () => {
    const { chooseDataFolder } = await import('./settings.js');
    await chooseDataFolder();
    dataText.textContent = ctx.info.dataPath;
  });
  return m.done;
}

export { clear };
