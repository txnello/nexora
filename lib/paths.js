// paths.js - data folder location and the "chosen data folder" pointer (port of AppInfo.ps1). Node only.
// Order of the data folder: NEXORA_DATA (tests / IT) > folder chosen by the user (pointer) > portable.flag > default user folder.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

export class StoreError extends Error {
  constructor(code, message, detail = '') {
    super(message);
    this.name = 'StoreError';
    this.code = code;
    this.detail = detail;
  }
}

const CI = process.platform === 'win32' || process.platform === 'darwin';

/** Path equality like PowerShell -ieq (case-insensitive on Windows and macOS). */
export function samePath(a, b) {
  return CI ? a.toLowerCase() === b.toLowerCase() : a === b;
}

export function pathStartsWith(p, dir) {
  const d = dir.endsWith(path.sep) ? dir : dir + path.sep;
  return CI ? p.toLowerCase().startsWith(d.toLowerCase()) : p.startsWith(d);
}

/** Get-NormalizedDataPath: absolute path without the trailing separator (a drive / filesystem root keeps it). */
export function normalizeDataPath(p) {
  if (typeof p !== 'string' || !path.isAbsolute(p)) throw new StoreError('pathNotAbsolute', 'The data folder path must be absolute.');
  const full = path.resolve(p);
  const root = path.parse(full).root;
  if (samePath(full.replace(/[\\/]+$/, ''), root.replace(/[\\/]+$/, ''))) return root;
  return full.replace(/[\\/]+$/, '');
}

/** Default (per-user) data folder: %LOCALAPPDATA%\Nexora on Windows, the standard user data folder elsewhere. */
export function defaultDataPath(env = process.env) {
  if (process.platform === 'win32') {
    const base = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, 'Nexora');
  }
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Nexora');
  return path.join(env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'Nexora');
}

function run(file, args) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: 15000 }, (err, stdout) => resolve({ err, stdout: String(stdout || '') }));
  });
}

function regExe() {
  const root = process.env.SystemRoot || 'C:\\Windows';
  return path.join(root, 'System32', 'reg.exe'); // absolute path: PATH is not trusted (Windows may expose Path instead of PATH)
}

/**
 * The folder chosen by the user is remembered outside the data folders. Windows: HKCU\Software\Nexora, value DataPath (same as the
 * PowerShell version, so both apps follow the same choice). macOS / Linux: a small JSON file in the user's config folder.
 * Tests pass a throw-away `registryKey` / `file` so the real pointer is never touched.
 */
export class DataPathPointer {
  constructor({ registryKey = process.env.NEXORA_REGISTRY_KEY || 'Software\\Nexora', file = null } = {}) {
    this.registryKey = registryKey;
    this.file = file || path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'Nexora', 'data-path.json');
  }

  async get() {
    if (process.platform === 'win32') {
      const { err, stdout } = await run(regExe(), ['query', `HKCU\\${this.registryKey}`, '/v', 'DataPath']);
      if (err) return null;
      const m = /DataPath\s+REG_SZ\s+(.*?)\s*$/m.exec(stdout.replace(/\r/g, ''));
      return m ? m[1] : null;
    }
    try { return JSON.parse(fs.readFileSync(this.file, 'utf8')).dataPath || null; } catch { return null; }
  }

  async set(p) {
    if (process.platform === 'win32') {
      const { err } = await run(regExe(), ['add', `HKCU\\${this.registryKey}`, '/v', 'DataPath', '/t', 'REG_SZ', '/d', p, '/f']);
      if (err) throw new Error('Could not save the data folder choice: ' + err.message);
      return;
    }
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify({ dataPath: p }), 'utf8');
  }

  async delete() {
    if (process.platform === 'win32') { await run(regExe(), ['delete', `HKCU\\${this.registryKey}`, '/f']); return; }
    try { fs.unlinkSync(this.file); } catch { /* not there */ }
  }
}

/**
 * Get-DefaultDataPath + Get-SavedDataPath. `appRoot` = folder of the application (portable.flag, legacy Data folder).
 */
export async function resolveDataPath({ env = process.env, pointer, appRoot }) {
  if (env.NEXORA_DATA) return env.NEXORA_DATA;
  const saved = await readSavedPath(pointer, env);
  if (saved) return saved;
  if (appRoot && fs.existsSync(path.join(appRoot, 'portable.flag'))) return path.join(appRoot, 'Data');
  return defaultDataPath(env);
}

async function readSavedPath(pointer, env = process.env) {
  if (!pointer) return null;
  let value = await pointer.get();
  if (value && value.trim()) {
    value = value.trim();
    if (!path.isAbsolute(value)) throw new StoreError('savedPathInvalid', 'The saved data folder path is invalid: ' + value, value);
    return normalizeDataPath(value);
  }
  // pointer file of versions <= 1.0.5 (Windows only): read once and migrated to the registry
  if (process.platform === 'win32') {
    const legacy = path.join(defaultDataPath(env), 'data-path.txt');
    if (fs.existsSync(legacy)) {
      const text = fs.readFileSync(legacy, 'utf8').replace(/^\uFEFF/, '').trim();
      if (!text || !path.isAbsolute(text)) throw new StoreError('savedPathInvalid', 'The saved data folder path is invalid: ' + legacy, legacy);
      const p = normalizeDataPath(text);
      try { await pointer.set(p); } catch { /* best effort */ }
      return p;
    }
  }
  return null;
}

/** Import-LegacyData: first launch in a new data folder - copies the data of the old <app>\Data folder (nothing is moved or deleted). */
export function importLegacyData(appRoot, target) {
  if (!appRoot) return false;
  const legacy = path.join(appRoot, 'Data');
  if (!fs.existsSync(legacy)) return false;
  if (samePath(path.resolve(legacy).replace(/[\\/]+$/, ''), path.resolve(target).replace(/[\\/]+$/, ''))) return false;
  for (const f of ['tasks.json', 'settings.json', 'history.json']) if (fs.existsSync(path.join(target, f))) return false;
  const files = ['tasks.json', 'settings.json', 'history.json'].filter((f) => fs.existsSync(path.join(legacy, f)));
  if (files.length === 0) return false;
  fs.mkdirSync(target, { recursive: true });
  for (const f of files) fs.copyFileSync(path.join(legacy, f), path.join(target, f));
  const bk = path.join(legacy, 'Backups');
  if (fs.existsSync(bk)) fs.cpSync(bk, path.join(target, 'Backups'), { recursive: true, force: true });
  return true;
}
