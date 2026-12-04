// preview-api.js - browser implementation of the api adapter. Data lives in localStorage under the "nexora-preview:" prefix and is
// SEPARATE from the desktop data (it never reads or writes the desktop files). Backups are kept in localStorage and exported as JSON.
const P = 'nexora-preview:';
const FILES = ['tasks.json', 'settings.json', 'history.json'];
const MAX_SNAPSHOTS = 40;

const ls = () => window.localStorage;
function getSnapshots() { try { return JSON.parse(ls().getItem(P + 'snapshots') || '[]'); } catch { return []; } }
function putSnapshots(list) { ls().setItem(P + 'snapshots', JSON.stringify(list.slice(-MAX_SNAPSHOTS))); }

function unsupported(what) { return () => { throw new Error(what + ' is only available in the desktop application.'); }; }

export async function createPreviewApi() {
  let version = '';
  try { version = (await (await fetch('version.json')).json()).version || ''; } catch { version = ''; }
  const readRaw = (name) => ls().getItem(P + name);
  const store = {
    async readJson(name) {
      if (!FILES.includes(name)) throw new Error('Unknown data file');
      const raw = readRaw(name);
      const res = { data: null, source: 'missing', warning: null, name };
      if (raw === null) return res;
      try { res.data = JSON.parse(raw); res.source = 'main'; } catch { res.warning = 'unusable'; }
      return res;
    },
    async writeJson(name, obj) {
      if (!FILES.includes(name)) throw new Error('Unknown data file');
      ls().setItem(P + name, JSON.stringify(obj));
    },
    async createSnapshot(reason) {
      const files = {};
      for (const f of FILES) { const r = readRaw(f); if (r !== null) files[f] = r; }
      if (!Object.keys(files).length) return null;
      const list = getSnapshots();
      const id = 'preview-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
      list.push({ id, date: new Date().toISOString(), reason: String(reason), files });
      putSnapshots(list);
      return id;
    },
    async listSnapshots() {
      return getSnapshots().map((s) => ({ path: s.id, name: s.id, date: s.date, reason: s.reason, sizeKB: Math.round((JSON.stringify(s.files).length / 1024) * 10) / 10 }));
    },
    async deleteSnapshot(id) { putSnapshots(getSnapshots().filter((s) => s.id !== id)); },
    async restoreArchive(id) {
      const snap = getSnapshots().find((s) => s.id === id) || (pendingImport && pendingImport.id === id ? pendingImport : null);
      if (!snap) throw new Error('Backup not found.');
      await store.createSnapshot('pre-import');
      for (const f of FILES) { if (snap.files[f] !== undefined) ls().setItem(P + f, snap.files[f]); else ls().removeItem(P + f); }
      pendingImport = null;
    },
    hasData: unsupported('Changing the data folder'),
    beginSwitch: unsupported('Changing the data folder'),
    readFolderJson: unsupported('Changing the data folder'),
    backupExistingFolder: unsupported('Changing the data folder'),
    activateSwitch: unsupported('Changing the data folder'),
    copyBackups: unsupported('Changing the data folder'),
    copyProjectFolders: unsupported('Changing the data folder'),
    // project folders need the file system: not available in the browser preview
    folderCreate: unsupported('Project folders'),
    folderList: async () => null,
    folderRemove: unsupported('Project folders'),
    folderPruneEmpty: async () => 0,
    folderOpen: unsupported('Project folders'),
    commitSwitch: unsupported('Changing the data folder'),
    rollbackSwitch: unsupported('Changing the data folder'),
  };
  let pendingImport = null;
  const system = {
    async getInfo() {
      return { version, dataPath: 'Browser storage (localStorage, preview only)', platform: 'web', packaged: false, test: false, preview: true,
        systemTheme: window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark', locale: navigator.language || 'en', startHidden: false };
    },
    async openExternal(url) {
      const u = new URL(url);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('Invalid link');
      window.open(u.href, '_blank', 'noopener,noreferrer');
    },
    async openDonate() { window.open('https://ko-fi.com/txnello', '_blank', 'noopener,noreferrer'); },
    openDataFolder: unsupported('Opening the data folder'),
    chooseFolder: unsupported('Changing the data folder'),
    async exportBackup() {
      const files = {};
      for (const f of FILES) { const r = readRaw(f); if (r !== null) files[f] = r; }
      const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13).replace('T', '-');
      const name = `Nexora-preview-backup-${stamp}.json`;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify({ nexoraPreviewBackup: 1, files })], { type: 'application/json' }));
      a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      return { name };
    },
    importBackup() {
      return new Promise((resolve, reject) => {
        const input = document.createElement('input');
        input.type = 'file'; input.accept = '.json,application/json';
        input.onchange = async () => {
          const file = input.files && input.files[0];
          if (!file) { resolve(null); return; }
          try {
            const obj = JSON.parse(await file.text());
            if (!obj || obj.nexoraPreviewBackup !== 1 || !obj.files || !obj.files['tasks.json']) throw new Error('Not a NEXORA preview backup.');
            pendingImport = { id: 'import-' + Date.now(), files: obj.files };
            resolve({ path: pendingImport.id, name: file.name });
          } catch (e) { reject(e); }
        };
        input.oncancel = () => resolve(null);
        input.click();
      });
    },
    async applyPreferences() { return { applied: false, reason: 'preview' }; },
    async log() {},
    async quit() {},
    on() { return () => {}; },
  };
  return { kind: 'preview', store, system };
}
