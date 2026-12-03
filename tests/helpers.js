// Shared helpers of the test suite. Every test uses a throw-away data folder; nothing outside the OS temp folder is touched.
import fs from 'node:fs';
import { FileStore, makeTempDir } from '../lib/storage.js';
import { App } from '../renderer/core/app.js';
import { setLanguage } from '../renderer/core/i18n.js';
import { registerTable } from '../renderer/core/i18n.js';

const it = JSON.parse(fs.readFileSync(new URL('../renderer/locales/it.json', import.meta.url), 'utf8'));
registerTable('it', it);

const dirs = [];
export function tempDir(prefix) { const d = makeTempDir(prefix); dirs.push(d); return d; }
export function cleanupTemp() { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); }

/** A controllable clock: clock.now is the current time, clock.advance(ms) moves it. */
export function makeClock(start = new Date()) {
  const c = { now: new Date(start.getTime()), advance(ms) { c.now = new Date(c.now.getTime() + ms); }, fn: () => new Date(c.now.getTime()) };
  return c;
}

export async function makeApp({ dir = tempDir(), clock = makeClock(), language = 'en' } = {}) {
  setLanguage(language);
  const store = new FileStore(dir, { lock: false });
  const app = new App(store, { clock: clock.fn, log: () => {} });
  await app.init();
  return { app, store, dir, clock };
}

export const startOfToday = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** New-In of Run-Tests.ps1 */
export function newIn(code, title = 'Prova', due = null, prio = 'medium', status = 'todo', ref = 'Anna', link = '') {
  return { Code: code, Title: title, Description: 'desc', Referent: ref, Link: link, StatusId: status, PriorityId: prio, DueDate: due };
}
