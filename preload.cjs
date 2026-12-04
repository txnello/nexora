'use strict';
// preload.cjs - the ONLY bridge between the renderer and the main process (contextIsolation + sandbox).
// It exposes a small, fixed API (`window.api`); every call is a named IPC channel that main.js validates again.
const { contextBridge, ipcRenderer } = require('electron');

async function call(channel, ...args) {
  const r = await ipcRenderer.invoke('nexora:' + channel, ...args);
  if (r && r.ok) return r.value;
  const err = new Error((r && r.error && r.error.message) || 'Operation failed');
  if (r && r.error && r.error.code) err.code = r.error.code;
  throw err;
}

const listeners = new Set();
ipcRenderer.on('nexora:event', (_e, ev) => { for (const fn of listeners) { try { fn(ev); } catch { /* a listener must not break the others */ } } });

contextBridge.exposeInMainWorld('api', {
  kind: 'electron',
  store: {
    readJson: (name) => call('store:readJson', name),
    writeJson: (name, obj) => call('store:writeJson', name, obj),
    createSnapshot: (reason) => call('store:createSnapshot', reason),
    listSnapshots: () => call('store:listSnapshots'),
    deleteSnapshot: (p) => call('store:deleteSnapshot', p),
    restoreArchive: (p) => call('store:restoreArchive', p),
    hasData: (p) => call('store:hasData', p),
    beginSwitch: (p) => call('store:beginSwitch', p),
    readFolderJson: (d) => call('store:readFolderJson', d),
    backupExistingFolder: (d) => call('store:backupExistingFolder', d),
    activateSwitch: () => call('store:activateSwitch'),
    copyBackups: (from, to) => call('store:copyBackups', from, to),
    copyProjectFolders: (from, to, names) => call('store:copyProjectFolders', from, to, names),
    folderCreate: (name) => call('store:folderCreate', name),
    folderList: () => call('store:folderList'),
    folderRemove: (name) => call('store:folderRemove', name),
    folderPruneEmpty: (names) => call('store:folderPruneEmpty', names),
    folderOpen: (name) => call('store:folderOpen', name),
    commitSwitch: () => call('store:commitSwitch'),
    rollbackSwitch: () => call('store:rollbackSwitch'),
  },
  system: {
    getInfo: () => call('system:getInfo'),
    openExternal: (url) => call('system:openExternal', url),
    openDonate: () => call('system:openDonate'),
    openDataFolder: () => call('system:openDataFolder'),
    chooseFolder: (opts) => call('system:chooseFolder', opts),
    exportBackup: (opts) => call('system:exportBackup', opts),
    importBackup: (opts) => call('system:importBackup', opts),
    applyPreferences: (prefs) => call('system:applyPreferences', prefs),
    log: (message, level) => call('system:log', message, level),
    quit: () => call('system:quit'),
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  },
});
