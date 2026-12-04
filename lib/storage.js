// storage.js - file based store of NEXORA (port of Storage.ps1 + data-folder lock of AppInfo.ps1). Node only, no Electron.
// Same files and rules as the PowerShell version: tasks.json / settings.json / history.json, atomic writes with .bak copy,
// Backups\ (snapshot-*.zip, corrotto-*), Logs\app.log. The renderer core talks to it through the "store" contract (see docs/TECHNICAL.md).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createZip, readZip, bytesToText } from '../renderer/core/zip.js';
import { StoreError, normalizeDataPath, samePath, pathStartsWith } from './paths.js';
import { ProjectFolders } from './projectFolders.js';

export const DATA_FILES = Object.freeze(['tasks.json', 'settings.json', 'history.json']);
const LOCK_NAME = '.nexora.lock';

const pad = (n, l = 2) => String(n).padStart(l, '0');
const stamp = (d = new Date(), withMs = false) =>
  `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}` + (withMs ? `-${pad(d.getMilliseconds(), 3)}` : '');
const exists = (p) => fs.existsSync(p);

/** Parses JSON text as PowerShell 5.1 ConvertFrom-Json would accept it: a BOM is ignored, empty / "null" is an error. */
export function parseJsonText(raw, label = '') {
  const text = String(raw).replace(/^﻿/, '');
  if (text.trim() === '') throw new Error('Empty file: ' + label);
  const obj = JSON.parse(text);
  if (obj === null) throw new Error('Invalid JSON: ' + label);
  return obj;
}

function readJsonStrict(file) {
  return parseJsonText(fs.readFileSync(file, 'utf8'), file);
}

/** Single-instance protection of a data folder: an exclusively created lock file holding the PID (stale locks of dead processes are taken over). */
function isAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

export function acquireFolderLock(dir) {
  const file = path.join(dir, LOCK_NAME);
  fs.mkdirSync(dir, { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(file, 'wx');
      fs.writeSync(fd, String(process.pid));
      fs.closeSync(fd);
      return { file, release() { try { if (fs.readFileSync(file, 'utf8').trim() === String(process.pid)) fs.unlinkSync(file); } catch { /* gone */ } } };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let pid = NaN;
      try { pid = Number(fs.readFileSync(file, 'utf8').trim()); } catch { /* unreadable */ }
      if (pid === process.pid) return { file, release() { try { fs.unlinkSync(file); } catch { /* gone */ } } };
      if (Number.isInteger(pid) && pid > 0 && isAlive(pid)) return null; // another running instance uses the folder
      try { fs.unlinkSync(file); } catch { return null; } // stale lock
    }
  }
  return null;
}

export class FileStore {
  /**
   * @param {string} dataPath data folder
   * @param {{appRoot?:string, pointer?:{set(p:string):Promise<void>}, now?:()=>Date, lock?:boolean}} [opts]
   */
  constructor(dataPath, opts = {}) {
    this.dataPath = normalizeDataPath(dataPath);
    this.appRoot = opts.appRoot || null;
    this.pointer = opts.pointer || null;
    this.now = opts.now || (() => new Date());
    this.useLock = opts.lock !== false;
    this.lock = null;
    this._switch = null;
    this.projectFolders = new ProjectFolders(() => this.dataPath);
    this._init(this.dataPath);
  }

  get backupPath() { return path.join(this.dataPath, 'Backups'); }
  filePath(name) {
    if (!DATA_FILES.includes(name)) throw new StoreError('badName', 'Unknown data file: ' + name);
    return path.join(this.dataPath, name);
  }

  _init(dir) {
    for (const d of [dir, path.join(dir, 'Backups'), path.join(dir, 'Logs')]) fs.mkdirSync(d, { recursive: true });
    this.dataPath = dir;
  }

  /** Takes the lock of the data folder; false when another instance uses it. */
  acquire() {
    if (!this.useLock) return true;
    if (this.lock) return true;
    this.lock = acquireFolderLock(this.dataPath);
    return !!this.lock;
  }

  close() { if (this.lock) { this.lock.release(); this.lock = null; } }

  // ------------------------------------------------------------------ log
  log(message, level = 'INFO') {
    try {
      const dir = path.join(this.dataPath, 'Logs');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, 'app.log');
      if (exists(file) && fs.statSync(file).size > 1024 * 1024) fs.renameSync(file, file + '.old');
      const d = this.now();
      const line = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} [${level}] ${String(message).replace(/[\r\n]+/g, ' ')}\n`;
      fs.appendFileSync(file, line, 'utf8');
    } catch { /* logging never fails the app */ }
  }

  // ------------------------------------------------------------------ JSON files
  /** Atomic write: temp file, copy of the previous file to .bak, replace. */
  async writeJson(name, obj) {
    const file = this.filePath(name);
    const json = JSON.stringify(obj, null, 4);
    const tmp = file + '.tmp';
    await fs.promises.writeFile(tmp, json, 'utf8');
    if (exists(file)) await fs.promises.copyFile(file, file + '.bak');
    await fs.promises.rename(tmp, file);
  }

  /** @returns {{data:any, source:'main'|'backup'|'missing', warning:null|'restored'|'unusable', name:string}} */
  async readJson(name) {
    const file = this.filePath(name);
    const result = { data: null, source: 'missing', warning: null, name };
    if (!exists(file)) return result;
    try {
      result.data = readJsonStrict(file);
      result.source = 'main';
      return result;
    } catch (e) {
      this.log(`Corrupt file ${name} : ${e.message}`, 'ERROR');
      try { fs.copyFileSync(file, path.join(this.backupPath, `corrotto-${stamp(this.now())}-${name}`)); } catch { /* best effort */ }
      const bak = file + '.bak';
      if (exists(bak)) {
        try {
          result.data = readJsonStrict(bak);
          result.source = 'backup';
          result.warning = 'restored';
          return result;
        } catch { /* fall through */ }
      }
      result.source = 'missing';
      result.warning = 'unusable';
      return result;
    }
  }

  // ------------------------------------------------------------------ snapshots (zip)
  async createSnapshot(reason = 'auto', destinationFile = undefined) {
    const safe = String(reason).replace(/[^A-Za-z0-9-]/g, '');
    let dest = destinationFile;
    if (!dest) dest = path.join(this.backupPath, `snapshot-${stamp(this.now(), true)}-${safe}.zip`);
    else if (typeof dest !== 'string' || !path.isAbsolute(dest) || !/\.zip$/i.test(dest)) throw new StoreError('badPath', 'Invalid backup destination.');
    const entries = [];
    for (const f of DATA_FILES) {
      const p = path.join(this.dataPath, f);
      if (exists(p)) entries.push({ name: f, data: new Uint8Array(fs.readFileSync(p)), date: fs.statSync(p).mtime });
    }
    if (entries.length === 0) return null;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const bytes = await createZip(entries);
    const tmp = dest + '.tmp';
    fs.writeFileSync(tmp, bytes);
    fs.renameSync(tmp, dest);
    this.log('Snapshot created: ' + dest);
    return dest;
  }

  async listSnapshots() {
    const dir = this.backupPath;
    if (!exists(dir)) return [];
    const out = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!ent.isFile() || !/^snapshot-.*\.zip$/i.test(ent.name)) continue;
      const p = path.join(dir, ent.name);
      const st = fs.statSync(p);
      const m = /^snapshot-\d{8}-\d{6}-\d{3}-(.*)$/.exec(ent.name.replace(/\.zip$/i, ''));
      out.push({ path: p, name: ent.name, date: st.mtime, reason: m ? m[1] : '', sizeKB: Math.round((st.size / 1024) * 10) / 10 });
    }
    return out.sort((a, b) => b.date - a.date);
  }

  _assertInBackups(p) {
    if (typeof p !== 'string' || !path.isAbsolute(p)) throw new StoreError('badPath', 'Invalid backup path.');
    if (!pathStartsWith(path.resolve(p), this.backupPath)) throw new StoreError('badPath', 'The file is not in the Backups folder.');
  }

  async deleteSnapshot(p) {
    this._assertInBackups(p);
    if (!/^snapshot-.*\.zip$/i.test(path.basename(p))) throw new StoreError('badPath', 'Not a snapshot file.');
    fs.unlinkSync(p);
  }

  /** Test-BackupArchive: needs tasks.json, every known file must be valid JSON. Returns { ok, error, entries:[{name, text}] }. */
  async testArchive(zipPath) {
    const res = { ok: false, error: null, entries: [] };
    if (typeof zipPath !== 'string' || !path.isAbsolute(zipPath) || !exists(zipPath)) { res.error = 'File not found.'; return res; }
    try {
      const zip = readZip(new Uint8Array(fs.readFileSync(zipPath)));
      const names = zip.map((e) => e.name);
      if (!names.includes('tasks.json')) { res.error = 'The backup does not contain tasks.json.'; return res; }
      for (const f of DATA_FILES) { // only known names: no path traversal
        const e = zip.find((x) => x.name === f);
        if (!e) continue;
        const text = bytesToText(await e.read());
        parseJsonText(text, f);
        res.entries.push({ name: f, text });
      }
      res.ok = true;
      return res;
    } catch (e) {
      res.error = 'Invalid archive: ' + e.message;
      return res;
    }
  }

  /** Restore-BackupArchive: validates, takes a 'pre-import' snapshot of the current data, then replaces the files atomically. */
  async restoreArchive(zipPath) {
    const check = await this.testArchive(zipPath);
    if (!check.ok) throw new StoreError('badArchive', check.error);
    await this.createSnapshot('pre-import');
    for (const { name, text } of check.entries) {
      const dst = path.join(this.dataPath, name);
      const tmp = dst + '.tmp';
      fs.writeFileSync(tmp, text.replace(/^﻿/, ''), 'utf8');
      if (exists(dst)) fs.copyFileSync(dst, dst + '.bak');
      fs.renameSync(tmp, dst);
    }
    this.log('Backup restored from ' + zipPath);
  }

  // ------------------------------------------------------------------ folders
  hasData(dir) {
    for (const n of DATA_FILES) if (exists(path.join(dir, n)) || exists(path.join(dir, n + '.bak'))) return true;
    const bk = path.join(dir, 'Backups');
    if (exists(bk)) {
      const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).some((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : true));
      if (walk(bk)) return true;
    }
    return false;
  }

  /** Backup-ExistingDataDirectory: copy of the data files and of Backups into <dir>\Nexora-data-backup-<stamp>. */
  async backupExistingFolder(dir) {
    const s = stamp(this.now(), true);
    let backup = path.join(dir, `Nexora-data-backup-${s}`);
    while (exists(backup)) backup = path.join(dir, `Nexora-data-backup-${s}-${crypto.randomBytes(16).toString('hex')}`);
    fs.mkdirSync(backup, { recursive: true });
    for (const n of DATA_FILES) for (const f of [n, n + '.bak']) {
      const src = path.join(dir, f);
      if (exists(src)) fs.copyFileSync(src, path.join(backup, f));
    }
    const bk = path.join(dir, 'Backups');
    if (exists(bk)) fs.cpSync(bk, path.join(backup, 'Backups'), { recursive: true, force: true });
    return backup;
  }

  // ---- project folders (<data folder>ProjectFolders<name>); see renderer/core/folders.js
  async folderCreate(name) { return this.projectFolders.create(name); }
  async folderList() { return this.projectFolders.list(); }
  /** Full path of an existing project folder (for the main process to open it), or null. */
  folderPath(name) { return this.projectFolders.resolve(name); }
  async folderRemove(name) { return this.projectFolders.remove(name); }
  async folderPruneEmpty(keepNames) { return this.projectFolders.pruneEmpty(keepNames); }
  async copyProjectFolders(from, to, names) { return this.projectFolders.copy(from, to, names); }

  async copyBackups(from, to) {
    const src = path.join(from, 'Backups');
    if (!exists(src)) return;
    const dst = path.join(to, 'Backups');
    fs.mkdirSync(dst, { recursive: true });
    for (const e of fs.readdirSync(src)) fs.cpSync(path.join(src, e), path.join(dst, e), { recursive: true, force: true });
  }

  /** Read-DataDirectoryJson: main file, else .bak, else null. Throws when the file found is not valid JSON. */
  async readFolderJson(dir) {
    const out = {};
    for (const n of DATA_FILES) {
      const f = path.join(path.resolve(dir), n);
      if (exists(f)) out[n.replace('.json', '')] = readJsonStrict(f);
      else if (exists(f + '.bak')) out[n.replace('.json', '')] = readJsonStrict(f + '.bak');
      else out[n.replace('.json', '')] = null;
    }
    return out;
  }

  // ------------------------------------------------------------------ data folder switch (see App.switchDataDirectory)
  async beginSwitch(target) {
    const tgt = normalizeDataPath(target);
    const current = this.dataPath;
    if (samePath(tgt, current)) return { same: true, target: tgt, hasData: false, current };
    if (this.appRoot) {
      const app = normalizeDataPath(this.appRoot);
      if (samePath(tgt, app) || pathStartsWith(tgt, app)) throw new StoreError('insideApp', 'The data folder must be outside the application folder.');
    }
    if (pathStartsWith(tgt, current) || pathStartsWith(current, tgt)) {
      throw new StoreError('nested', 'The new data folder cannot be inside or above the current data folder.');
    }
    const hasData = this.hasData(tgt);
    let newLock = null;
    if (this.useLock) {
      fs.mkdirSync(tgt, { recursive: true });
      newLock = acquireFolderLock(tgt);
      if (!newLock) throw new StoreError('inUse', 'NEXORA is already using the selected data folder.');
    }
    this._switch = { target: tgt, current, newLock, activated: false, committed: false };
    return { same: false, target: tgt, hasData, current };
  }

  async activateSwitch() {
    const s = this._switch;
    if (!s) throw new StoreError('noSwitch', 'No data folder change in progress.');
    this._init(s.target);
    s.activated = true;
  }

  async commitSwitch() {
    const s = this._switch;
    if (!s) return;
    if (this.pointer) await this.pointer.set(s.target);
    s.committed = true;
    if (this.lock) this.lock.release(); // old folder
    this.lock = s.newLock;
    this._switch = null;
  }

  async rollbackSwitch() {
    const s = this._switch;
    if (!s) return;
    try { if (s.activated) this._init(s.current); } finally {
      if (s.newLock) s.newLock.release();
      this._switch = null;
    }
    if (this.pointer && s.committed) await this.pointer.set(s.current);
  }
}

/** Temp folder helper for tests / selftest. */
export function makeTempDir(prefix = 'nexora-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}
