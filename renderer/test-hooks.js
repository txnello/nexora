// test-hooks.js - loaded ONLY when the page URL has ?test=1 (set by main.js in selftest / test mode, with temp data).
// Gives the selftest driver (lib/selftest.js) a few entry points; nothing here is reachable in a normal run.
import { setLanguage, t } from './core/i18n.js';
import { newId, formatIsoDateTime } from './core/utils.js';
import { showAbout, showMessage, showItemDialog, showDataFolderChoice } from './ui/common.js';
import { showTaskDialog, showTodoPicker } from './ui/taskdialog.js';

export function installTestHooks({ ctx, ui, setView, rebuild, newTask, refreshAll }) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const closeDialogs = () => { for (const d of document.querySelectorAll('dialog[open]')) d.dispatchEvent(new Event('cancel', { cancelable: true })); };
  window.__nx = {
    version: ctx.info.version,
    view: () => ui.view,
    go: (v) => { closeDialogs(); setView(v); return ui.view; },
    async setLanguage(lang) { const s = ctx.app.state.settings; s.language = lang; await ctx.app.saveSettings(); setLanguage(lang); rebuild(ui.view); return lang; },
    async setTheme(theme) { const s = ctx.app.state.settings; s.theme = theme; await ctx.app.saveSettings(); rebuild(ui.view); await ctx.applySystemPreferences({ withLogin: false }); return theme; },
    closeDialogs,
    async setWeekStart(n) { ctx.app.state.settings.weekStart = n; await ctx.app.saveSettings(); return n; },
    dialogs: () => document.querySelectorAll('dialog[open]').length,
    openNewTask: () => { showTaskDialog(''); return true; },
    openTask: (id) => { showTaskDialog(id || ctx.app.state.tasks[0].id); return true; },
    openAbout: () => { showAbout(); return true; },
    openMessage: () => { showMessage({ title: t('Delete task {0}?', 'DEV-1001'), text: t('«{0}» will be permanently deleted. A safety backup is created first.', 'Example'), yes: t('Delete'), no: t('Cancel'), danger: true, icon: 'warn' }); return true; },
    openItem: () => { showItemDialog({ title: t('New status'), initial: { Name: '', Color: '#3B82F6', IsClosed: false, Value: 10 }, showValue: true, showClosed: true, valueLabel: t('Score weight (1-10, 10 = no reduction) *'), valueMin: 1, valueMax: 10, valueInteger: true, onSave: async () => {} }); return true; },
    openFolderChoice: () => { showDataFolderChoice('D:\\Example\\Nexora'); return true; },
    openPicker: () => { showTodoPicker(); return true; },
    /** Adds n tasks (and some to-dos) without a save per task: for the 2000-task list test. */
    async seedTasks(n) {
      const app = ctx.app; const s = app.state.settings; const now = formatIsoDateTime(new Date());
      for (let i = 0; i < n; i++) {
        const st = s.statuses[i % s.statuses.length]; const pr = s.priorities[i % s.priorities.length];
        const due = new Date(Date.now() + ((i % 40) - 10) * 86400000);
        app.state.tasks.push({ id: newId(), code: `SEED-${1000 + i}`, title: `Seed task ${i} ${'lorem ipsum '.repeat(i % 5)}`, description: i % 3 === 0 ? 'Some description text' : '',
          referent: ['Anna', 'Marco', 'Giulia'][i % 3], project: `Project ${i % 7}`, client: `Client ${i % 5}`, link: i % 4 === 0 ? 'https://example.com/' : '', todos: [], statusId: st.id, priorityId: pr.id,
          createdAt: now, updatedAt: now, dueDate: formatIsoDateTime(due).slice(0, 10), reminders: i % 4, lastReminderAt: null, completedAt: st.isClosed ? now : null, score: null });
      }
      await app.updateAllScoresAndSave();
      refreshAll();
      return app.state.tasks.length;
    },
    async addDemo() {
      const app = ctx.app;
      await app.addReferent('Anna Rossi').catch(() => {}); await app.addReferent('Marco Bianchi').catch(() => {});
      await app.addClient('Contoso').catch(() => {}); await app.addProject('Website').catch(() => {});
      const s = app.state.settings; const day = 86400000;
      const mk = async (title, code, extra) => app.addTask({ Code: code, Title: title, Description: extra.d || '', Referent: extra.r || 'Anna Rossi', Project: 'Website', Client: 'Contoso', Link: extra.l || '', StatusId: s.statuses[extra.s ?? 0].id, PriorityId: s.priorities[Math.min(extra.p ?? 2, s.priorities.length - 1)].id, DueDate: extra.due === undefined ? null : new Date(Date.now() + extra.due * day), Todos: extra.todos || [] });
      await mk('Prepare the quarterly report', 'DEV-1001', { due: -2, p: 3, d: 'Collect the figures from all departments and prepare the slides.', todos: [{ id: newId(), text: 'Collect figures', done: true }, { id: newId(), text: 'Draft slides', done: false }] });
      await mk('Fix login redirect bug', 'DEV-1002', { due: 1, p: 3, l: 'https://example.com/issue/42', r: 'Marco Bianchi' });
      await mk('Update the user guide', 'DEV-1003', { due: 12, p: 1, d: 'Screenshots are outdated.' });
      await mk('Reply to the supplier', 'DEV-1004', { p: 2 });
      await mk('Supercalifragilisticexpialidocious_unbroken_string_that_should_never_widen_any_container_or_push_buttons_out_of_the_dialog_or_the_table_layout_0123456789', 'DEV-1005', { due: 5, p: 4, d: 'x'.repeat(130) });
      const first = app.state.tasks[0];
      await app.addReminder(first.id);
      await app.addTodayItem('Call the dentist');
      refreshAll();
      return app.state.tasks.length;
    },
    // ---- project folder retention (real app, real main process, temp data): create, complete, move the completion date into the past, tick
    taskId: (code) => (ctx.app.state.tasks.find((x) => x.code === code) || {}).id || null,
    createFolder: async (id) => { const tk = await ctx.app.createProjectFolder(id); return tk.folder; },
    completeTask: async (id) => { await ctx.app.completeTask(id); return true; },
    setRetention: async (days) => { await ctx.app.setProjectFolderRetention(days); return days; },
    ageCompleted: async (id, hours) => { const tk = ctx.app.getTaskById(id); tk.completedAt = formatIsoDateTime(new Date(Date.now() - hours * 3600000)); await ctx.app.saveTasks(); return tk.completedAt; },
    tick: async () => ctx.app.checkDayRollover(),
    taskInfo: (id) => { const tk = ctx.app.getTaskById(id); return { folder: tk.folder, completedAt: tk.completedAt, history: ctx.app.getTaskHistory(id).map((e) => e.text) }; },
    async dropSeed() { const app = ctx.app; app.state.tasks = app.state.tasks.filter((x) => !/^SEED-/.test(x.code)); await app.updateAllScoresAndSave(); refreshAll(); return app.state.tasks.length; },
    state: () => ({ tasks: ctx.app.state.tasks.length, settings: ctx.app.state.settings }),
    errors: () => window.__nxErrors || [],
    wait,
  };
}
