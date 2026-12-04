// main.js - NEXORA main process (Electron). Owns everything that touches the operating system: data folder, files, tray, dialogs,
// login item, single instance. The renderer only talks to it through preload.cjs (see docs/TECHNICAL.md, "IPC contract").
import { app, BrowserWindow, ipcMain, dialog, shell, Tray, Menu, nativeTheme, nativeImage, protocol, net, session, powerMonitor } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DataPathPointer, resolveDataPath, normalizeDataPath, samePath, pathStartsWith, StoreError } from './lib/paths.js';
import { FileStore, DATA_FILES } from './lib/storage.js';
import { isValidFolderName } from './renderer/core/folders.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const RENDERER_ROOT = path.join(here, 'renderer');
const ORIGIN = 'nexora://app';
const APP_ID = 'com.txnello.nexora';
const DONATE_URL = 'https://ko-fi.com/txnello';
const IS_TEST = process.argv.includes('--selftest') || process.env.NEXORA_TEST === '1';
const THEME_BG = { dark: '#0E1014', light: '#F5F6F8' };
const SNAPSHOT_REASON = /^[a-z][a-z0-9-]{0,39}$/;

// The CSP is also in index.html (the browser preview has no main process); the header is the one that counts in Electron.
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

protocol.registerSchemesAsPrivileged([{ scheme: 'nexora', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

app.setAppUserModelId(APP_ID);
if (process.env.NEXORA_USERDATA) app.setPath('userData', path.resolve(process.env.NEXORA_USERDATA)); // tests and selftest only
if (IS_TEST) {
  // Safety net: a test run never touches the real data folder or its registry pointer.
  const data = process.env.NEXORA_DATA ? path.resolve(process.env.NEXORA_DATA) : '';
  if (!data || !pathStartsWith(data, os.tmpdir())) {
    console.error('Test mode needs NEXORA_DATA pointing inside the temp folder (' + os.tmpdir() + ').');
    app.exit(2);
  }
  if (!process.env.NEXORA_REGISTRY_KEY) process.env.NEXORA_REGISTRY_KEY = 'Software\\NexoraSelftest-' + process.pid;
  if (!process.env.NEXORA_USERDATA) app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'nexora-userdata-')));
}

const state = {
  win: null, splash: null, tray: null, store: null, pointer: null, quitting: false,
  prefs: { theme: 'dark', hideOnClose: false, openOnStartup: false, language: 'en' },
  trayLabels: { open: 'Open NEXORA', exit: 'Exit NEXORA' },
  approvedFolder: null, approvedImport: null, switching: null,
};

// ------------------------------------------------------------------ Helpers

const isPlainName = (s) => typeof s === 'string' && s.length > 0 && s.length < 260;

function trusted(event) {
  const url = event.senderFrame?.url || '';
  if (!url.startsWith(ORIGIN + '/')) throw new Error('Untrusted sender');
}

function handle(channel, fn) {
  ipcMain.handle('nexora:' + channel, async (event, ...args) => {
    trusted(event);
    try { return { ok: true, value: await fn(...args) }; } catch (e) {
      state.store?.log?.(`IPC ${channel} failed: ${e.message}`, 'ERROR');
      return { ok: false, error: { message: String(e.message || e), code: e instanceof StoreError ? e.code : '' } };
    }
  });
}

function requireStore() { if (!state.store) throw new Error('Store not ready'); return state.store; }

/** Only absolute http(s) links, max 2048 chars (the same rule as Test-TaskLink). */
function safeExternalUrl(url) {
  if (typeof url !== 'string' || url.length > 2048) throw new Error('Invalid link');
  const u = new URL(url.trim());
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('Invalid link');
  return u.href;
}

function brandIcon(size) {
  const img = nativeImage.createFromPath(path.join(RENDERER_ROOT, 'assets', 'branding', 'nexora-icon.png'));
  return size ? img.resize({ width: size, height: size }) : img;
}

// ------------------------------------------------------------------ Window

function createWindow() {
  const test = IS_TEST;
  const win = new BrowserWindow({
    width: 1700, height: 820, minWidth: test ? 0 : 780, minHeight: test ? 0 : 540,
    show: false, useContentSize: test, title: 'NEXORA', icon: brandIcon(), backgroundColor: THEME_BG[state.prefs.theme],
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(here, 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: false,
      backgroundThrottling: !test, // timers and rendering keep running in the background only while testing
      devTools: !app.isPackaged || test,
    },
  });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('will-attach-webview', (e) => e.preventDefault());
  win.on('close', (e) => {
    if (state.prefs.hideOnClose && !state.quitting) { e.preventDefault(); win.hide(); }
  });
  win.on('focus', () => sendEvent({ type: 'activated' }));
  win.once('ready-to-show', () => {
    closeSplash();
    if (!test) win.maximize();
    if (test) win.showInactive(); else win.show();
  });
  if (test) {
    win.webContents.on('console-message', (e) => { if (e.level === 'warning' || e.level === 'error') console.log(`[renderer ${e.level}] ${e.message} (${String(e.sourceId).split('/').pop()}:${e.lineNumber})`); });
    win.webContents.on('did-fail-load', (_e, code, desc, url) => console.log(`[load failed] ${code} ${desc} ${url}`));
    win.webContents.on('render-process-gone', (_e, d) => console.log('[renderer gone] ' + d.reason));
    win.webContents.on('preload-error', (_e, p, err) => console.log('[preload error] ' + err));
  }
  const query = test ? '?test=1' : '';
  win.loadURL(`${ORIGIN}/index.html${query}`);
  state.win = win;
  return win;
}

function sendEvent(ev) {
  if (state.win && !state.win.isDestroyed()) state.win.webContents.send('nexora:event', ev);
}

function showMainWindow() {
  const w = state.win;
  if (!w || w.isDestroyed()) return;
  if (!w.isVisible()) w.show();
  if (w.isMinimized()) w.restore();
  w.focus();
}

function showSplash() {
  if (IS_TEST) return;
  const s = new BrowserWindow({ width: 480, height: 280, frame: false, resizable: false, show: false, skipTaskbar: true, alwaysOnTop: true, transparent: false, backgroundColor: '#0E1014', webPreferences: { sandbox: true, contextIsolation: true } });
  s.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  s.loadURL(`${ORIGIN}/splash.html`);
  s.once('ready-to-show', () => s.show());
  state.splash = s;
}

function closeSplash() {
  if (state.splash && !state.splash.isDestroyed()) state.splash.close();
  state.splash = null;
}

// ------------------------------------------------------------------ Tray (hideOnClose)

function applyTray() {
  if (!state.prefs.hideOnClose) {
    if (state.tray) { state.tray.destroy(); state.tray = null; }
    return;
  }
  if (!state.tray) {
    state.tray = new Tray(brandIcon(process.platform === 'darwin' ? 18 : 32));
    state.tray.setToolTip('NEXORA');
    state.tray.on('double-click', showMainWindow);
    state.tray.on('click', () => { if (process.platform !== 'darwin') showMainWindow(); });
  }
  state.tray.setContextMenu(Menu.buildFromTemplate([
    { label: state.trayLabels.open, click: showMainWindow },
    { label: state.trayLabels.exit, click: () => quitApp() },
  ]));
}

function quitApp() { state.quitting = true; app.quit(); }

// ------------------------------------------------------------------ Login item

function applyLoginItem(enabled) {
  // Only an installed build can register itself: a development run would register the Electron binary.
  if (IS_TEST) return { applied: false, reason: 'test-mode' }; // tests must never touch the real autostart entry
  if (!app.isPackaged) return { applied: false, reason: 'not-packaged' };
  if (process.platform === 'linux') return { applied: false, reason: 'unsupported' };
  app.setLoginItemSettings({ openAtLogin: !!enabled, args: enabled ? ['--hidden'] : [] });
  return { applied: true };
}

// ------------------------------------------------------------------ IPC

function registerIpc() {
  // ---- store
  handle('store:readJson', (name) => requireStore().readJson(name));
  handle('store:writeJson', (name, obj) => {
    if (!DATA_FILES.includes(name)) throw new Error('Unknown data file');
    if (obj === null || typeof obj !== 'object') throw new Error('Invalid data');
    return requireStore().writeJson(name, obj);
  });
  handle('store:createSnapshot', (reason) => {
    if (typeof reason !== 'string' || !SNAPSHOT_REASON.test(reason)) throw new Error('Invalid backup reason');
    return requireStore().createSnapshot(reason);
  });
  handle('store:listSnapshots', () => requireStore().listSnapshots());
  handle('store:deleteSnapshot', (p) => { if (!isPlainName(p)) throw new Error('Invalid path'); return requireStore().deleteSnapshot(p); });
  handle('store:restoreArchive', (p) => {
    if (!isPlainName(p)) throw new Error('Invalid path');
    const store = requireStore();
    const inBackups = pathStartsWith(path.resolve(p), path.join(store.dataPath, 'Backups'));
    const approved = state.approvedImport && samePath(path.resolve(p), state.approvedImport);
    if (!inBackups && !approved) throw new Error('This file was not chosen by the user');
    state.approvedImport = null;
    return store.restoreArchive(path.resolve(p));
  });

  // ---- data folder switch: the folder comes from a dialog opened by the main process, never from the renderer
  handle('store:hasData', (p) => {
    if (!isPlainName(p) || !state.approvedFolder || !samePath(p, state.approvedFolder)) throw new Error('This folder was not chosen by the user');
    return requireStore().hasData(p);
  });
  handle('store:beginSwitch', async (p) => {
    if (!isPlainName(p) || !state.approvedFolder || !samePath(p, state.approvedFolder)) throw new Error('This folder was not chosen by the user');
    const begin = await requireStore().beginSwitch(p);
    state.switching = begin;
    return begin;
  });
  const needSwitch = () => { if (!state.switching) throw new Error('No folder switch in progress'); return state.switching; };
  handle('store:readFolderJson', (dir) => { const s = needSwitch(); if (!samePath(dir, s.target)) throw new Error('Invalid folder'); return requireStore().readFolderJson(dir); });
  handle('store:backupExistingFolder', (dir) => { const s = needSwitch(); if (!samePath(dir, s.target)) throw new Error('Invalid folder'); return requireStore().backupExistingFolder(dir); });
  handle('store:activateSwitch', () => { needSwitch(); return requireStore().activateSwitch(); });
  handle('store:copyBackups', (from, to) => {
    const s = needSwitch();
    if (!samePath(from, s.current) || !samePath(to, s.target)) throw new Error('Invalid folder');
    return requireStore().copyBackups(from, to);
  });
  handle('store:copyProjectFolders', (from, to, names) => {
    const s = needSwitch();
    if (!samePath(from, s.current) || !samePath(to, s.target)) throw new Error('Invalid folder');
    if (!Array.isArray(names) || names.length > 100000 || !names.every(isValidFolderName)) throw new Error('Invalid folder names');
    return requireStore().copyProjectFolders(from, to, names);
  });

  // ---- project folders: the renderer only ever sends a NAME; main validates it and resolves it inside <data>ProjectFolders
  handle('store:folderCreate', (name) => requireStore().folderCreate(String(name)));
  handle('store:folderList', () => requireStore().folderList());
  handle('store:folderRemove', (name) => requireStore().folderRemove(String(name)));
  handle('store:folderPruneEmpty', (names) => {
    if (!Array.isArray(names) || names.length > 100000 || !names.every(isValidFolderName)) throw new Error('Invalid folder names');
    return requireStore().folderPruneEmpty(names);
  });
  handle('store:folderOpen', async (name) => {
    const full = requireStore().folderPath(String(name));
    if (!full) throw new Error('The folder does not exist any more');
    const err = await shell.openPath(full);
    if (err) throw new Error(err);
    return true;
  });
  handle('store:commitSwitch', async () => { needSwitch(); const r = await requireStore().commitSwitch(); state.switching = null; state.approvedFolder = null; return r; });
  handle('store:rollbackSwitch', async () => { needSwitch(); const r = await requireStore().rollbackSwitch(); state.switching = null; state.approvedFolder = null; return r; });

  // ---- system
  handle('system:getInfo', () => ({
    version: app.getVersion(), dataPath: requireStore().dataPath, platform: process.platform, packaged: app.isPackaged, test: IS_TEST,
    systemTheme: nativeTheme.shouldUseDarkColors ? 'dark' : 'light', locale: app.getLocale(), startHidden: process.argv.includes('--hidden'),
  }));
  handle('system:openExternal', async (url) => { await shell.openExternal(safeExternalUrl(url)); });
  handle('system:openDonate', async () => { await shell.openExternal(DONATE_URL); });
  handle('system:openDataFolder', async () => {
    const err = await shell.openPath(requireStore().dataPath);
    if (err) throw new Error(err);
  });
  handle('system:chooseFolder', async ({ title, defaultPath } = {}) => {
    if (IS_TEST) return null; // dialogs cannot be answered in a test run
    const r = await dialog.showOpenDialog(state.win, {
      title: typeof title === 'string' ? title.slice(0, 200) : undefined, defaultPath: requireStore().dataPath,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (r.canceled || r.filePaths.length === 0) return null;
    state.approvedFolder = normalizeDataPath(r.filePaths[0]);
    return state.approvedFolder;
  });
  handle('system:exportBackup', async ({ title, filter } = {}) => {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/T(\d{4}).*/, '-$1');
    const r = await dialog.showSaveDialog(state.win, {
      title: typeof title === 'string' ? title.slice(0, 200) : undefined, defaultPath: path.join(app.getPath('documents'), `Nexora-backup-${stamp}.zip`),
      filters: [{ name: typeof filter === 'string' ? filter.slice(0, 80) : 'ZIP', extensions: ['zip'] }],
    });
    if (r.canceled || !r.filePath) return null;
    if (fs.existsSync(r.filePath)) fs.rmSync(r.filePath, { force: true });
    await requireStore().createSnapshot('manual', r.filePath);
    return { name: path.basename(r.filePath) };
  });
  handle('system:importBackup', async ({ title, filter } = {}) => {
    const r = await dialog.showOpenDialog(state.win, {
      title: typeof title === 'string' ? title.slice(0, 200) : undefined, properties: ['openFile'],
      filters: [{ name: typeof filter === 'string' ? filter.slice(0, 80) : 'ZIP', extensions: ['zip'] }],
    });
    if (r.canceled || r.filePaths.length === 0) return null;
    state.approvedImport = path.resolve(r.filePaths[0]);
    return { path: state.approvedImport, name: path.basename(state.approvedImport) };
  });
  handle('system:applyPreferences', ({ theme, hideOnClose, openOnStartup, language, trayLabels } = {}) => {
    if (theme === 'dark' || theme === 'light') {
      state.prefs.theme = theme;
      nativeTheme.themeSource = theme;
      if (state.win && !state.win.isDestroyed()) state.win.setBackgroundColor(THEME_BG[theme]);
    }
    if (typeof hideOnClose === 'boolean') state.prefs.hideOnClose = hideOnClose;
    if (language === 'en' || language === 'it') state.prefs.language = language;
    if (trayLabels && typeof trayLabels.open === 'string' && typeof trayLabels.exit === 'string') {
      state.trayLabels = { open: trayLabels.open.slice(0, 60), exit: trayLabels.exit.slice(0, 60) };
    }
    applyTray();
    return typeof openOnStartup === 'boolean' ? applyLoginItem(openOnStartup) : { applied: false, reason: 'unchanged' };
  });
  handle('system:log', (message, level) => {
    const lv = ['INFO', 'WARN', 'ERROR'].includes(level) ? level : 'INFO';
    requireStore().log(String(message).slice(0, 2000), lv);
  });
  handle('system:quit', () => quitApp());
}

// ------------------------------------------------------------------ Startup

async function start() {
  state.pointer = new DataPathPointer();
  const env = IS_TEST ? { ...process.env } : process.env;
  const dataPath = await resolveDataPath({ env, pointer: state.pointer, appRoot: app.getAppPath() });
  const store = new FileStore(dataPath, { appRoot: app.getAppPath(), pointer: state.pointer });
  let locked = false;
  try { locked = store.acquire(); } catch (e) { dialog.showErrorBox('NEXORA', String(e.message || e)); app.exit(1); return; }
  if (!locked) { dialog.showErrorBox('NEXORA', 'NEXORA is already running with this data folder (' + dataPath + ').'); app.exit(1); return; }
  state.store = store;
  store.log(`--- Application start (v${app.getVersion()}) ---`);

  protocol.handle('nexora', serveRenderer);
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  registerIpc();
  if (!process.argv.includes('--hidden')) showSplash();
  const win = createWindow();
  if (process.argv.includes('--hidden')) { win.once('ready-to-show', () => { /* stays in the tray if hideOnClose is on */ }); }

  powerMonitor.on('resume', () => sendEvent({ type: 'resume' }));
  if (IS_TEST) {
    const { runSelftest } = await import('./lib/selftest.js');
    runSelftest({ app, win, store, dataPath }).then(async (code) => { await cleanupTest(); app.exit(code); }, async (e) => { console.error(e); await cleanupTest(); app.exit(1); });
  }
}

/** Serves renderer/ over nexora://app/... (path traversal blocked) with the CSP header. */
async function serveRenderer(request) {
  const url = new URL(request.url);
  if (url.host !== 'app') return new Response('Not found', { status: 404 });
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { return new Response('Bad request', { status: 400 }); }
  const file = path.resolve(RENDERER_ROOT, '.' + rel);
  if (!pathStartsWith(file, RENDERER_ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response('Not found', { status: 404 });
  const res = await net.fetch(pathToFileURL(file).toString());
  const headers = new Headers(res.headers);
  headers.set('Content-Security-Policy', CSP);
  return new Response(res.body, { status: res.status, headers });
}

async function cleanupTest() {
  // the throw-away registry key of the test run (never the real one)
  if (process.platform === 'win32' && /NexoraSelftest-/.test(process.env.NEXORA_REGISTRY_KEY || '')) { try { await state.pointer.delete(); } catch { /* best effort */ } }
}

if (!app.requestSingleInstanceLock()) {
  app.exit(0);
} else {
  app.on('second-instance', showMainWindow);
  app.on('before-quit', () => { state.quitting = true; });
  app.on('will-quit', () => { try { state.store?.close(); } catch { /* ignore */ } });
  app.on('window-all-closed', () => { if (!state.prefs.hideOnClose || state.quitting) app.quit(); });
  app.whenReady().then(start).catch((e) => { dialog.showErrorBox('NEXORA', String(e && e.message || e)); app.exit(1); });
}
