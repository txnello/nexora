// projectFolders.js - the project folders on disk (<data folder>\ProjectFolders\<name>). Node only, no Electron.
// Every function validates the NAME again (the renderer is not trusted) and never follows links: a name can only ever resolve to a real
// directory directly inside ProjectFolders.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { StoreError } from './paths.js';
import { isValidFolderName, PROJECT_FOLDERS_DIR } from '../renderer/core/folders.js';

export class ProjectFolders {
  /** @param {() => string} getDataPath the CURRENT data folder (it changes when the user switches folder) */
  constructor(getDataPath, opts = {}) {
    this.getDataPath = getDataPath;
    this.rm = opts.rm || ((p) => fsp.rm(p, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 })); // retries: a sync client or an antivirus may hold a file for a moment
  }

  base(dataPath = this.getDataPath()) { return path.join(dataPath, PROJECT_FOLDERS_DIR); }

  /** Full path of an existing project folder, or null when it does not exist / is not a plain directory. */
  resolve(name, dataPath) {
    if (!isValidFolderName(name)) throw new Error('Invalid folder name');
    const full = path.join(this.base(dataPath), name);
    try {
      const st = fs.lstatSync(full);
      return st.isDirectory() && !st.isSymbolicLink() ? full : null;
    } catch { return null; }
  }

  /** Creates the folder; if the name is taken a number is added ("name (2)"). Returns the name actually used. */
  create(name) {
    if (!isValidFolderName(name)) throw new Error('Invalid folder name');
    const base = this.base();
    fs.mkdirSync(base, { recursive: true });
    for (let i = 1; i <= 99; i++) {
      const candidate = i === 1 ? name : `${name.slice(0, 94)} (${i})`;
      if (!isValidFolderName(candidate)) continue;
      try { fs.mkdirSync(path.join(base, candidate)); return candidate; } catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
    throw new Error('Could not find a free folder name');
  }

  /** Names of the folders that exist now; null when the list cannot be read (then nothing must be concluded from it). */
  list() {
    const base = this.base();
    try {
      return fs.readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.isSymbolicLink() && isValidFolderName(e.name)).map((e) => e.name);
    } catch (e) {
      if (e.code === 'ENOENT') return fs.existsSync(this.getDataPath()) ? [] : null;
      return null;
    }
  }

  /**
   * Deletes the folder and everything in it. Returns false when it was already gone.
   * On Windows a folder shown in a file manager window, or a file open in a program (or being synced by OneDrive), cannot be deleted
   * (EPERM / EBUSY). The deletion is retried; if only the empty folder itself is still held the content is gone and that counts as done
   * (the empty leftover is removed later by pruneEmpty); if files remain a StoreError 'folderBusy' says so.
   */
  async remove(name) {
    const full = this.resolve(name);
    if (!full) return false;
    const busy = (code) => new StoreError('folderBusy', `The folder could not be deleted because it or some of its files are in use (${code}).`);
    const BUSY = ['EPERM', 'EBUSY', 'ENOTEMPTY', 'EACCES'];
    let first;
    try { await this.rm(full); return true; } catch (e) { if (!BUSY.includes(e && e.code)) throw e; first = e; }
    // A held folder stops the recursive delete at once, before the files are removed: delete the content first, then the folder itself.
    let entries;
    try { entries = await fsp.readdir(full); } catch (e) { if (e.code === 'ENOENT') return true; throw busy(first.code); }
    for (const entry of entries) { try { await this.rm(path.join(full, entry)); } catch { /* reported below if it is still there */ } }
    try { await fsp.rmdir(full); return true; } catch (e) {
      if (e.code === 'ENOENT') return true;
      let left;
      try { left = await fsp.readdir(full); } catch (e2) { left = e2.code === 'ENOENT' ? null : undefined; }
      if (left === null) return true;
      if (Array.isArray(left) && left.length === 0) return true; // only the empty folder itself is held: the content is gone (pruned later)
      throw busy(e.code || first.code);
    }
  }

  /** Removes the EMPTY folders that no task uses (leftovers of a deletion that was blocked by an open window). */
  async pruneEmpty(keepNames) {
    const keep = new Set(keepNames);
    const list = this.list() || [];
    let n = 0;
    for (const name of list) {
      if (keep.has(name)) continue;
      const full = this.resolve(name);
      if (!full) continue;
      try { if ((await fsp.readdir(full)).length === 0) { await fsp.rmdir(full); n++; } } catch { /* still held: next time */ }
    }
    return n;
  }

  /** Copies the named folders from one data folder to another (used when the data folder is changed). Returns the names copied. */
  copy(fromDataPath, toDataPath, names) {
    const copied = [];
    for (const name of names) {
      const src = this.resolve(name, fromDataPath);
      if (!src) continue;
      const dstBase = this.base(toDataPath);
      fs.mkdirSync(dstBase, { recursive: true });
      fs.cpSync(src, path.join(dstBase, name), { recursive: true, force: true });
      copied.push(name);
    }
    return copied;
  }
}
