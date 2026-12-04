// First day of the week (new in the Electron version): default, repair of bad values, and the calendar setting reaching the app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { repairSettings, getDefaultSettings } from '../renderer/core/config.js';

test('weekStart: Sunday (0) by default, for new and old settings files', () => {
  assert.equal(getDefaultSettings().weekStart, 0);
  assert.equal(repairSettings({}).weekStart, 0);
  assert.equal(repairSettings(null).weekStart, 0);
});

test('weekStart: valid values are kept, invalid ones fall back to Sunday', () => {
  for (const v of [0, 1, 2, 3, 4, 5, 6]) assert.equal(repairSettings({ weekStart: v }).weekStart, v);
  assert.equal(repairSettings({ weekStart: 1.0 }).weekStart, 1);
  for (const bad of [7, -1, 'x', null, NaN]) assert.equal(repairSettings({ weekStart: bad }).weekStart, 0, String(bad));
});
