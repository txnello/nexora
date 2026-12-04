// main.js (renderer) - boot sequence. Port of Start-Nexora: storage -> state -> language -> version check -> daily backup -> window.
import { App } from './core/app.js';
import { registerTable, setLanguage, t } from './core/i18n.js';
import { loadApi } from './api.js';
import { ctx } from './ui/ctx.js';
import { buildShell, applyTheme, setView, refreshAll, updateFilterCombos, showToast, setHeader, installGlobalHandlers, startClock, dayRollover, updateThemeButton, newTask, ui } from './ui/shell.js';
import { showMessage, showItemDialog, showUiError, errorText } from './ui/common.js';
import { loadSettingsView } from './ui/settings.js';

async function loadTable(code) {
  const res = await fetch(`locales/${code}.json`);
  if (!res.ok) throw new Error('Cannot load the ' + code + ' translations');
  registerTable(code, await res.json());
}

/** Sends the preferences main needs to know (theme of the title bar, tray, login item). */
async function applySystemPreferences({ withLogin = true } = {}) {
  const s = ctx.app.state.settings;
  const payload = { theme: s.theme, hideOnClose: !!s.hideOnClose, language: s.language, trayLabels: { open: t('Open NEXORA'), exit: t('Exit NEXORA') } };
  if (withLogin) payload.openOnStartup = !!s.openOnStartup;
  return ctx.api.system.applyPreferences(payload);
}

function rebuild(view) {
  const root = document.getElementById('root');
  const keep = view || ui.view;
  setLanguage(ctx.app.state.settings.language);
  applyTheme(ctx.app.state.settings.theme);
  document.documentElement.lang = ctx.app.state.settings.language;
  buildShell(root);
  updateFilterCombos();
  setView(keep);
}

async function promptUserName() {
  if (!ctx.app.testUserNamePromptNeeded()) return;
  const saved = await showItemDialog({
    title: t('Welcome to NEXORA'),
    hint: t('What is your name? NEXORA needs it: «My tasks» shows the tasks assigned to you and the name is the default owner of new tasks. Any name will do, but it should match the owner name used on your tasks. You can change it later in Settings.'),
    initial: { Name: '', Color: '#6B7280', IsClosed: false }, showColor: false, maxName: 80, cancelLabel: t('Exit NEXORA'),
    onSave: (d) => ctx.app.setUserNameFromPrompt(d.Name),
  });
  if (saved) refreshAll(); else await ctx.api.system.quit();
}

async function showWarnings() {
  const w = ctx.app.state.warnings;
  if (w && w.length > 0) await showMessage({ title: t('Data warning'), text: w.join('\n\n'), icon: 'warn' });
}

async function afterReload(previousLanguage) {
  const s = ctx.app.state.settings;
  setLanguage(s.language); applyTheme(s.theme);
  await applySystemPreferences();
  if (previousLanguage !== s.language) rebuild(); else { updateThemeButton(); updateFilterCombos(); if (ui.view === 'settings') loadSettingsView(); else refreshAll(); }
}

async function boot() {
  const api = await loadApi();
  ctx.api = api;
  ctx.info = await api.system.getInfo();
  await loadTable('it');
  const log = (m) => { api.system.log(String(m), 'INFO').catch(() => {}); };
  const app = new App(api.store, { system: { setOpenAtLogin: async () => {} }, log });
  ctx.app = app;
  await app.init();
  await app.maintainProjectFolders(); // forget links to folders deleted outside NEXORA, apply the retention period
  const s = app.state.settings;
  setLanguage(s.language);
  applyTheme(s.theme);
  document.documentElement.lang = s.language;
  try { await app.invokeVersionCheck(ctx.info.version); } catch (e) { log('Version check failed: ' + errorText(e)); }
  try { await app.invokeDailySnapshot(s.maxBackups); } catch (e) { log('Daily backup failed: ' + errorText(e)); }

  ctx.toast = showToast; ctx.setHeader = setHeader; ctx.refreshAll = refreshAll; ctx.refreshTasks = () => refreshAll(); ctx.applySystemPreferences = applySystemPreferences;
  ctx.rebuild = rebuild;
  ctx.afterPreferences = async (langChanged) => {
    const st = ctx.app.state.settings;
    setLanguage(st.language); applyTheme(st.theme);
    await applySystemPreferences();
    if (langChanged) { rebuild('settings'); showToast(t('Preferences saved')); return; }
    updateThemeButton(); loadSettingsView(); refreshAll(); showToast(t('Preferences saved'));
  };
  ctx.afterRestore = async () => afterReload(ctx.app.state.settings.language);
  ctx.afterSwitch = async (prevLang) => {
    await afterReload(prevLang);
    if (ctx.app.state.warnings.length > 0) await showMessage({ title: t('Data warning'), text: ctx.app.state.warnings.join('\n\n'), icon: 'warn' });
    await promptUserNameAgain();
  };
  // after a restore the language may differ: afterReload compares with the language in the restored data, so remember the current one
  ctx.afterRestore = async () => { const prev = document.documentElement.lang; await afterReload(prev); };

  // the main process learns the preferences it needs (title-bar theme, tray, login item)
  api.system.applyPreferences({ theme: s.theme, hideOnClose: !!s.hideOnClose, language: s.language, openOnStartup: !!s.openOnStartup, trayLabels: { open: t('Open NEXORA'), exit: t('Exit NEXORA') } }).catch((e) => log('applyPreferences: ' + errorText(e)));

  rebuild('dashboard');
  installGlobalHandlers();
  startClock();
  api.system.on((ev) => {
    if (ev && (ev.type === 'activated' || ev.type === 'resume')) dayRollover().catch(() => {});
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) dayRollover().catch(() => {}); });
  window.addEventListener('error', (e) => { log('Unhandled error: ' + (e.message || '')); });
  window.addEventListener('unhandledrejection', (e) => { log('Unhandled rejection: ' + errorText(e.reason)); showUiError(e.reason); });

  if (new URLSearchParams(location.search).get('test') === '1') {
    const { installTestHooks } = await import('./test-hooks.js');
    installTestHooks({ ctx, ui, setView, rebuild, newTask, refreshAll });
  }
  document.documentElement.dataset.ready = '1';
  await showWarnings();
  try { await promptUserName(); } catch (e) { log('User name prompt failed: ' + errorText(e)); }
}

async function promptUserNameAgain() { await promptUserName(); }

boot().catch((e) => {
  const root = document.getElementById('root');
  root.textContent = 'NEXORA could not start: ' + errorText(e);
  root.className = 'fatal';
  document.documentElement.dataset.ready = 'error';
});
