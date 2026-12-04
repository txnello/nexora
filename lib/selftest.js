// selftest.js - `npm run selftest`: starts the real app on temporary demo data, walks the main screens and dialogs, switches theme and
// language, checks for errors / overflow / list size, and writes a log and screenshots to a temp folder (never to the real data folder).
//   NEXORA_SHOTS=full  -> screenshots at 360x640, 390x844, 768x1024, 1024x768, 1280x800, 1920x1080 for every screen, both themes, both languages
//   NEXORA_SHOTS=quick -> 1280x800 and 390x844, dark/light, English
//   (unset)            -> no screenshots
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const VIEWPORTS = [[360, 640], [390, 844], [768, 1024], [1024, 768], [1280, 800], [1920, 1080]];
const VIEWS = ['dashboard', 'today', 'all', 'mine', 'byref', 'byclient', 'byproject', 'done', 'settings'];
const DIALOGS = ['openNewTask', 'openTask', 'openAbout', 'openMessage', 'openItem', 'openFolderChoice', 'openPicker'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const OVERFLOW_PROBE = `(() => {
  const bad = []; const W = innerWidth;
  if (document.documentElement.scrollWidth > W + 1) bad.push('page scrollWidth ' + document.documentElement.scrollWidth + ' > ' + W);
  for (const d of document.querySelectorAll('dialog[open]')) {
    const dr = d.getBoundingClientRect();
    if (d.scrollWidth > d.clientWidth + 1) bad.push('dialog ' + d.className + ' scrollWidth ' + d.scrollWidth + ' > ' + d.clientWidth);
    if (dr.right > W + 1 || dr.left < -1) bad.push('dialog ' + d.className + ' outside the viewport');
    for (const b of d.querySelectorAll('button,input,select,textarea')) {
      const r = b.getBoundingClientRect(); if (!r.width) continue;
      if (r.right > dr.right + 1 || r.left < dr.left - 1) bad.push('control outside dialog: ' + (b.textContent || b.className).trim().slice(0, 30));
    }
  }
  if (!document.querySelector('dialog[open]')) {
    for (const el of document.querySelectorAll('.card, .stat, .btn, .pill, .page-head, .filters, .actions')) {
      if (el.closest('.table-scroll') && innerWidth > 768) continue;
      const r = el.getBoundingClientRect(); if (!r.width) continue;
      if (r.right > W + 1) bad.push('overflows viewport: ' + el.className + ' right=' + Math.round(r.right));
    }
  }
  return bad;
})()`;

export async function runSelftest({ app, win, store, dataPath }) {
  const wc = win.webContents;
  const outDir = process.env.NEXORA_SELFTEST_OUT ? path.resolve(process.env.NEXORA_SELFTEST_OUT) : fs.mkdtempSync(path.join(os.tmpdir(), 'nexora-selftest-out-'));
  fs.mkdirSync(outDir, { recursive: true });
  const shotsMode = process.env.NEXORA_SHOTS || '';
  const log = []; const failures = [];
  const say = (m) => { log.push(m); console.log(m); };
  const ok = (cond, name, detail = '') => { if (cond) say('  ok   ' + name); else { failures.push(name + (detail ? ' :: ' + detail : '')); say('  FAIL ' + name + (detail ? ' :: ' + detail : '')); } };
  const js = (code) => wc.executeJavaScript(code, true);
  const nx = (call) => js(`window.__nx.${call}`);
  let shotCount = 0;

  async function waitReady() {
    for (let i = 0; i < 100; i++) { if ((await js('document.documentElement.dataset.ready')) === '1') return true; await sleep(100); }
    return false;
  }
  async function shot(name, w, h) {
    const dir = path.join(outDir, `${w}x${h}`); fs.mkdirSync(dir, { recursive: true });
    const img = await wc.capturePage();
    fs.writeFileSync(path.join(dir, name + '.png'), img.toPNG());
    shotCount++;
  }
  async function size(w, h) {
    // The window may have been clamped by an earlier small size: reset the limits and retry until the content area matches.
    for (let i = 0; i < 4; i++) {
      if (win.isMaximized()) win.unmaximize();
      win.setMinimumSize(0, 0); win.setMaximumSize(0, 0); win.setResizable(true);
      win.setContentSize(w, h);
      await sleep(250);
      const [cw, ch] = win.getContentSize();
      if (cw === w && ch === h) return;
      const b = win.getBounds(); const c = win.getContentBounds();
      win.setBounds({ x: b.x, y: b.y, width: w + (b.width - c.width), height: h + (b.height - c.height) });
      await sleep(250);
      const [cw2, ch2] = win.getContentSize();
      if (cw2 === w && ch2 === h) return;
    }
    const got = win.getContentSize();
    say(`  note: could not set the content size to ${w}x${h}; got ${got[0]}x${got[1]}`);
  }
  async function checkLayout(label) {
    const bad = await js(OVERFLOW_PROBE);
    ok(bad.length === 0, 'layout ' + label, bad.slice(0, 4).join(' | '));
    const errs = await nx('errors()');
    ok(errs.length === 0, 'no UI errors ' + label, errs.join(' | '));
  }

  say(`NEXORA selftest - data folder ${dataPath}, output ${outDir}`);
  if (!(await waitReady())) { ok(false, 'renderer boot', 'timeout'); await finish(); return 1; }
  ok(true, 'renderer booted');
  ok((await nx('version')) === app.getVersion(), 'version comes from package.json', await nx('version'));

  // first run: the welcome dialog asks for a name
  await sleep(300);
  const welcome = await js(`!!document.querySelector('dialog.dlg-item[open]')`);
  ok(welcome, 'welcome dialog on first run');
  if (welcome) {
    await js(`(() => { const d = document.querySelector('dialog[open]'); const i = d.querySelector('input[type=text]'); i.value = 'Anna Rossi'; i.dispatchEvent(new Event('input')); [...d.querySelectorAll('button')].find(b => b.classList.contains('btn-primary')).click(); })()`);
    await sleep(400);
  }
  ok((await nx('dialogs()')) === 0, 'welcome dialog closed after saving the name');
  const demoCount = await nx('addDemo()');
  ok(demoCount === 5, 'demo data created', String(demoCount));
  await size(1280, 800);

  // ---- every view renders; 5 tasks on the dashboard
  for (const v of VIEWS) {
    await nx(`go('${v}')`); await sleep(180);
    await checkLayout('view ' + v);
  }
  await nx(`go('dashboard')`); await sleep(150);
  const rows = await js(`document.querySelectorAll('tr.row').length`);
  ok(rows === 5, 'dashboard lists the 5 open tasks', String(rows));

  // ---- selection model: the tick is the selection. Click a row = it alone is ticked; the boxes add rows; the buttons act on the ticked rows
  const btns = () => js(`[...document.querySelectorAll('.actions .btn.action')].map(b => b.disabled ? 'x' : 'o').join('')`);
  const ticked = () => js(`[...document.querySelectorAll('tr.row')].map((r, i) => r.querySelector('input[type=checkbox]').checked ? i : -1).filter(i => i >= 0).join(',')`);
  const hl = () => js(`[...document.querySelectorAll('tr.row')].map((r, i) => r.classList.contains('selected') ? i : -1).filter(i => i >= 0).join(',')`);
  const clickRow = (i) => js(`document.querySelectorAll('tr.row')[${i}].querySelector('td.c-code').click()`);
  const clickBox = (i) => js(`document.querySelectorAll('tr.row')[${i}].querySelector('input[type=checkbox]').click()`);
  ok((await btns()) === 'xxxxx', 'nothing ticked: action buttons disabled', await btns());
  await clickRow(0); await sleep(80);
  ok((await ticked()) === '0' && (await hl()) === '0', 'clicking a row ticks it (and highlights it)', (await ticked()) + ' / ' + (await hl()));
  ok((await btns()) === 'ooooo', 'one ticked row: all five action buttons enabled', await btns());
  await clickBox(2); await sleep(80);
  ok((await ticked()) === '0,2' && (await hl()) === '0,2', 'the boxes add rows to the selection', await ticked());
  ok((await btns()) === 'xoooo', 'two ticked rows: Open disabled, group actions enabled', await btns());
  await clickRow(1); await sleep(80);
  ok((await ticked()) === '1' && (await hl()) === '1', 'clicking a row removes the other ticks', await ticked());
  await clickBox(0); await clickRow(3); await sleep(80);
  ok((await ticked()) === '3', 'tick a row, then click another: only the clicked one stays ticked', await ticked());
  await clickBox(3); await sleep(80);
  ok((await ticked()) === '' && (await btns()) === 'xxxxx', 'unticking the last row clears the selection', (await ticked()) + ' ' + (await btns()));

  // ---- first day of the week: Sunday by default, the task calendar follows the setting
  const dows = () => js(`(() => { const d = document.querySelector('dialog[open]'); d.querySelector('.cal-btn').click(); return [...document.querySelectorAll('.cal-pop .cal-dow')].map(e => e.textContent).join(','); })()`);
  await nx('setLanguage("en")');
  for (const [ws, first] of [[0, 'Sun'], [1, 'Mon'], [6, 'Sat']]) {
    await nx(`setWeekStart(${ws})`); await nx('openNewTask()'); await sleep(200);
    const row = await dows();
    ok(row.split(',')[0] === first && row.split(',').length === 7, 'calendar week starts on ' + first + ' (weekStart ' + ws + ')', row);
    await nx('closeDialogs()'); await sleep(100);
  }
  await nx('setWeekStart(0)');

  // ---- Yes / No order and keyboard
  await nx('openMessage()'); await sleep(150);
  const order = await js(`[...document.querySelectorAll('dialog[open] .dlg-actions.yesno button')].map(b => b.dataset.role).join(',')`);
  ok(order === 'yes,no', 'confirmation dialogs: Yes on the left, No on the right', order);
  const focusYes = await js(`document.activeElement && document.activeElement.dataset.role`);
  ok(focusYes === 'yes', 'confirmation dialogs: initial focus on Yes (Enter = Yes)', String(focusYes));
  await nx('closeDialogs()'); await sleep(100);

  // ---- dialogs open without errors and without overflow
  for (const d of DIALOGS) {
    await nx(`${d}()`); await sleep(200);
    ok((await nx('dialogs()')) >= 1, 'dialog ' + d + ' opens');
    await checkLayout('dialog ' + d);
    await nx('closeDialogs()'); await sleep(120);
  }
  ok((await nx('dialogs()')) === 0, 'Esc closes the dialogs');

  // ---- project folder: create / delete from the task dialog (the "Open" button is not clicked: it would open a file manager window)
  const sideBtn = (label) => `[...document.querySelectorAll('dialog[open] .task-side button')].find(b => b.textContent.trim() === '${label}')`;
  await nx('openTask()'); await sleep(250);
  ok(await js(`!!${sideBtn('Create folder')} && !${sideBtn('Create folder')}.hidden && ${sideBtn('Open folder')}.hidden`), 'task dialog: "Create folder" is offered when the task has no folder');
  await js(`${sideBtn('Create folder')}.click()`); await sleep(400);
  const fname = await js(`document.querySelector('dialog[open] .folder-name').textContent`);
  ok(/^DEV-1001 - /.test(fname) && fs.existsSync(path.join(dataPath, 'ProjectFolders', fname)), 'task dialog: the project folder is created on disk and shown', fname);
  ok(await js(`!${sideBtn('Open folder')}.hidden && !${sideBtn('Delete folder')}.hidden && ${sideBtn('Create folder')}.hidden`), 'task dialog: Open and Delete replace Create once the folder exists');
  await checkLayout('dialog task with a project folder');
  if (shotsMode) await shot('dialog-TaskFolder-' + (await js('document.documentElement.dataset.theme')) + '-en', ...(await js('[innerWidth, innerHeight]')));
  await js(`${sideBtn('Delete folder')}.click()`); await sleep(200);
  ok((await js(`document.querySelector('dialog[open] .dlg-actions.yesno button').dataset.role`)) === 'yes', 'deleting the folder asks for confirmation (Yes on the left)');
  await js(`document.querySelector('dialog[open] .dlg-actions.yesno button[data-role=yes]').click()`); await sleep(400);
  ok(!fs.existsSync(path.join(dataPath, 'ProjectFolders', fname)) && (await js(`!${sideBtn('Create folder')}.hidden`)), 'task dialog: the folder is deleted from disk and the task shows no folder');
  await nx('closeDialogs()'); await sleep(120);

  // ---- retention through the real main process: 1 day after completion the folder goes (the clock is not touched: the completion date is moved)
  {
    const id = await nx("taskId('DEV-1002')");
    const name = await nx(`createFolder('${id}')`);
    const dir = path.join(dataPath, 'ProjectFolders', name);
    fs.writeFileSync(path.join(dir, 'work.txt'), 'my file');
    await nx('setRetention(1)');
    ok(fs.existsSync(dir), 'retention: an open task keeps its folder');
    await nx(`completeTask('${id}')`);
    await nx('tick()');
    ok(fs.existsSync(path.join(dir, 'work.txt')), 'retention: just completed (1-day period): the folder is still there');
    await nx(`ageCompleted('${id}', 23)`); await nx('tick()');
    ok(fs.existsSync(path.join(dir, 'work.txt')), 'retention: 23 hours after completion: the folder is still there');
    await nx(`ageCompleted('${id}', 25)`);
    const r = await nx('tick()');
    ok(r.folders === 1 && !fs.existsSync(dir), 'retention: 25 hours after completion the folder and its file are deleted by the next tick', JSON.stringify(r));
    const info = await nx(`taskInfo('${id}')`);
    ok(info.folder === '' && info.history.some((x) => /retention period/.test(x)), 'retention: the link is removed and the history says why');
    await nx('setRetention(30)');
  }

  // ---- settings: retention period (numeric field, "no limit" asks for confirmation)
  await nx(`go('settings')`); await sleep(200);
  const card = `[...document.querySelectorAll('section.card')].find(c => c.querySelector('h3') && c.querySelector('h3').textContent === 'Project folders')`;
  ok(await js(`!!${card}`), 'settings: the Project folders card exists');
  ok((await js(`${card}.querySelector('input[type=text]').value`)) === '30', 'settings: the retention period is 30 days by default');
  await js(`(() => { const c = ${card}; const i = c.querySelector('input[type=text]'); i.value = '0'; c.querySelector('button.btn-primary').click(); })()`); await sleep(200);
  ok(await js(`!${card}.querySelector('.form-error:not([hidden])').hidden`), 'settings: 0 days is rejected with a message');
  await js(`(() => { const c = ${card}; const i = c.querySelector('input[type=text]'); i.value = '7'; i.dispatchEvent(new Event('input')); c.querySelector('button.btn-primary').click(); })()`); await sleep(300);
  ok((await js('window.__nx.state().settings.projectFolderRetentionDays')) === 7, 'settings: 7 days is saved');
  await js(`${card}.querySelector('input[type=checkbox]').click()`); await sleep(250);
  ok((await js(`document.querySelectorAll('dialog[open]').length`)) === 1, 'settings: "no limit" shows a warning dialog');
  await checkLayout('settings no-limit warning');
  await js(`document.querySelector('dialog[open] .dlg-actions.yesno button[data-role=yes]').click()`); await sleep(250);
  ok(await js(`${card}.querySelector('input[type=text]').disabled`), 'settings: confirming "no limit" disables the numeric field and shows the warning');
  await js(`${card}.querySelector('button.btn-primary').click()`); await sleep(300);
  ok((await js('window.__nx.state().settings.projectFolderRetentionDays')) === null, 'settings: "no limit" is saved as null');
  await js(`${card}.querySelector('input[type=checkbox]').click()`); await sleep(150); // back to a number
  await js(`(() => { const c = ${card}; const i = c.querySelector('input[type=text]'); i.value = '30'; i.dispatchEvent(new Event('input')); c.querySelector('button.btn-primary').click(); })()`); await sleep(300);
  ok((await js('window.__nx.state().settings.projectFolderRetentionDays')) === 30, 'settings: back to 30 days');
  await nx(`go('dashboard')`); await sleep(100);

  // ---- theme and language
  for (const lang of ['it', 'en']) {
    await nx(`setLanguage('${lang}')`); await sleep(200);
    const title = await js(`document.querySelector('.page-title').textContent`);
    ok(title.length > 0, 'language ' + lang + ' rebuilds the window', title);
    await checkLayout('language ' + lang);
  }
  for (const theme of ['light', 'dark']) {
    await nx(`setTheme('${theme}')`); await sleep(200);
    ok((await js(`document.documentElement.dataset.theme`)) === theme, 'theme ' + theme);
  }

  // ---- 2000 tasks: paginated list
  const t0 = Date.now();
  const total = await nx('seedTasks(2000)');
  await nx(`go('all')`); await sleep(200);
  const ms = Date.now() - t0;
  const drawn = await js(`document.querySelectorAll('tr.row').length`);
  const more = await js(`!!document.querySelector('tr.more-row')`);
  ok(total >= 2005, '2000 tasks added', String(total));
  ok(drawn <= 160 && more, 'long list is paginated (rows drawn: ' + drawn + ', "show more" present)');
  ok(ms < 8000, 'seeding + drawing 2000 tasks took ' + ms + ' ms');
  const search = await js(`(() => { const t = performance.now(); const i = document.getElementById('search'); i.value = 'Seed task 1999'; i.dispatchEvent(new Event('input')); return Math.round(performance.now() - t); })()`);
  ok(search < 1500, 'search across 2000 tasks took ' + search + ' ms');
  await js(`(() => { const i = document.getElementById('search'); i.value = ''; i.dispatchEvent(new Event('input')); })()`);

  // ---- files written by the main process are valid JSON
  for (const f of ['tasks.json', 'settings.json', 'history.json']) {
    let valid = false; try { JSON.parse(fs.readFileSync(path.join(dataPath, f), 'utf8').replace(/^﻿/, '')); valid = true; } catch { valid = false; }
    ok(valid, 'data file ' + f + ' is valid JSON');
  }
  ok(fs.readdirSync(path.join(dataPath, 'Backups')).some((x) => /^snapshot-.*\.zip$/.test(x)), 'daily backup exists');

  // ---- screenshots
  if (shotsMode) {
    // a lighter data set for the pictures
    await nx('dropSeed()');
    let viewports = shotsMode === 'full' ? VIEWPORTS : [[1280, 800], [390, 844]];
    // NEXORA_VIEWPORTS="768x1024,360x640" restricts the matrix (handy while iterating on the layout)
    if (process.env.NEXORA_VIEWPORTS) viewports = process.env.NEXORA_VIEWPORTS.split(',').map((s) => s.split('x').map(Number)).filter((p) => p.length === 2 && p.every((n) => n > 0));
    const themes = ['dark', 'light'];
    const langs = shotsMode === 'full' ? ['en', 'it'] : ['en'];
    for (const [w, h] of viewports) {
      await size(w, h);
      for (const lang of langs) for (const theme of themes) {
        await nx(`setLanguage('${lang}')`); await nx(`setTheme('${theme}')`); await sleep(150);
        for (const v of VIEWS) {
          await nx(`go('${v}')`); await sleep(150); await shot(`${v}-${theme}-${lang}`, w, h); await checkLayout(`${w}x${h} ${v} ${theme} ${lang}`);
          if (v === 'settings') { // the preferences, startup and backup cards are below the fold
            await js(`(() => { const s = document.querySelector('.view-settings'); if (s) s.scrollTop = 1e6; window.scrollTo(0, 1e6); })()`); await sleep(150);
            await shot(`settings-end-${theme}-${lang}`, w, h);
            await js(`(() => { const s = document.querySelector('.view-settings'); if (s) s.scrollTop = 0; window.scrollTo(0, 0); })()`);
          }
        }
        for (const d of DIALOGS) {
          await nx(`go('dashboard')`); await nx(`${d}()`); await sleep(220);
          await shot(`dialog-${d.replace(/^open/, '')}-${theme}-${lang}`, w, h);
          await checkLayout(`${w}x${h} ${d} ${theme} ${lang}`);
          await nx('closeDialogs()'); await sleep(100);
        }
      }
    }
    say(`screenshots: ${shotCount} written to ${outDir}`);
  }

  return finish();

  async function finish() {
    fs.writeFileSync(path.join(outDir, 'selftest.log'), log.join('\n') + '\n');
    say(failures.length === 0 ? 'SELFTEST PASSED' : `SELFTEST FAILED (${failures.length}): ` + failures.join(' ;; '));
    return failures.length === 0 ? 0 : 1;
  }
}
