// merge.js - merge of two data folders (port of Get-MergedAppDataState in Storage.ps1). Pure: no storage access.
import { t } from './i18n.js';
import { newId, getProp, str, eqi, lc, dateOnly, psSort, compareValues } from './utils.js';
import { getStatusScoreValue } from './priority.js';
import { repairSettings, DEFAULT_NAMES } from './config.js';
import { repairTasks, repairHistory, convertToTodayState } from './tasks.js';

function isMergeDefaultSettingName(id, name) {
  for (const language of ['en', 'it']) {
    const names = DEFAULT_NAMES[language];
    const key = Object.keys(names).find((k) => eqi(k, id));
    if (key !== undefined && eqi(name, String(names[key]))) return true;
  }
  return false;
}

function uniqueId(used) {
  let id;
  do { id = newId(); } while (used.has(lc(id)));
  used.add(lc(id));
  return id;
}

/**
 * @param {{settings:any, tasks:any, history:any}|object} targetRaw raw JSON objects read from the destination folder (null when missing)
 * @param {object} state the current in-memory state (the "source")
 * @returns the merged state { settings, tasks, history, today, warnings, lastScoreDay }
 */
export function mergeAppData(targetRaw, state, now = new Date()) {
  const targetSettings = repairSettings(targetRaw.settings);
  const sourceSettings = repairSettings(state.settings);
  const targetRawTasks = targetRaw.tasks;
  const targetTasks = repairTasks(getProp(targetRawTasks, 'tasks', []), targetSettings, now);
  const targetHistory = repairHistory(getProp(targetRaw.history, 'entries', []));
  const mergeWarnings = [...(state.warnings || [])];

  const statusIds = new Map();
  const usedStatusIds = new Set(targetSettings.statuses.map((x) => lc(x.id)));
  for (const item of sourceSettings.statuses) {
    let existing = targetSettings.statuses.find((x) => eqi(x.name, item.name));
    if (!existing && isMergeDefaultSettingName(item.id, item.name)) {
      const def = targetSettings.statuses.find((x) => eqi(x.id, item.id) && isMergeDefaultSettingName(x.id, x.name));
      if (def) existing = def;
    }
    if (existing) { statusIds.set(lc(item.id), String(existing.id)); continue; }
    let id = String(item.id);
    if (usedStatusIds.has(lc(id))) id = uniqueId(usedStatusIds);
    else usedStatusIds.add(lc(id));
    statusIds.set(lc(item.id), id);
    targetSettings.statuses.push({
      id, name: item.name, color: item.color, isClosed: !!item.isClosed,
      scoreValue: getStatusScoreValue(item.id, sourceSettings.statuses),
    });
  }

  const priorityIds = new Map();
  const usedPriorityIds = new Set(targetSettings.priorities.map((x) => lc(x.id)));
  for (const item of sourceSettings.priorities) {
    let existing = targetSettings.priorities.find((x) => eqi(x.name, item.name));
    if (!existing && isMergeDefaultSettingName(item.id, item.name)) {
      const def = targetSettings.priorities.find((x) => eqi(x.id, item.id) && isMergeDefaultSettingName(x.id, x.name));
      if (def) existing = def;
    }
    if (existing) { priorityIds.set(lc(item.id), String(existing.id)); continue; }
    let id = String(item.id);
    if (usedPriorityIds.has(lc(id))) id = uniqueId(usedPriorityIds);
    else usedPriorityIds.add(lc(id));
    priorityIds.set(lc(item.id), id);
    targetSettings.priorities.push({ id, name: item.name, color: item.color, value: Number(item.value) });
  }

  const mergeNamed = (key, prefixless) => {
    const used = new Set(targetSettings[key].map((x) => lc(x.id)));
    for (const item of sourceSettings[key]) {
      if (targetSettings[key].some((x) => eqi(x.name, item.name))) continue;
      let id = String(item.id);
      if (used.has(lc(id))) id = uniqueId(used);
      else used.add(lc(id));
      targetSettings[key].push({ id, name: item.name });
    }
    return used;
  };
  const usedReferentIds = mergeNamed('referents');
  const usedProjectIds = mergeNamed('projects');
  const usedClientIds = mergeNamed('clients');

  const sourceRawTasks = state.tasks.map((task) => ({
    id: task.id, code: task.code, title: task.title, description: task.description,
    referent: task.referent, project: task.project, client: task.client, link: task.link, folder: task.folder, todos: task.todos,
    statusId: statusIds.get(lc(task.statusId)), priorityId: priorityIds.get(lc(task.priorityId)),
    createdAt: task.createdAt, updatedAt: task.updatedAt, dueDate: task.dueDate, reminders: task.reminders,
    lastReminderAt: task.lastReminderAt, completedAt: task.completedAt,
  }));
  const sourceTasks = repairTasks(sourceRawTasks, targetSettings, now);

  const addMissing = (key, field, used) => {
    for (const task of [...targetTasks, ...sourceTasks]) {
      const name = String(task[field]).trim();
      if (!name || targetSettings[key].some((x) => eqi(x.name, name))) continue;
      targetSettings[key].push({ id: uniqueId(used), name });
    }
  };
  addMissing('referents', 'referent', usedReferentIds);
  addMissing('projects', 'project', usedProjectIds);
  addMissing('clients', 'client', usedClientIds);

  const usedTaskIds = new Set();
  const usedTaskCodes = new Set();
  for (const task of targetTasks) { usedTaskIds.add(lc(task.id)); usedTaskCodes.add(lc(task.code)); }
  const taskIdMap = new Map();
  for (const task of sourceTasks) {
    const oldId = String(task.id);
    if (usedTaskIds.has(lc(oldId))) task.id = uniqueId(usedTaskIds);
    else usedTaskIds.add(lc(oldId));
    taskIdMap.set(lc(oldId), String(task.id));
    if (usedTaskCodes.has(lc(task.code))) {
      const originalCode = String(task.code);
      do {
        if (targetSettings.nextCodeNumber > 99999999) throw new Error(t('No task codes remain for merging data.'));
        task.code = `${targetSettings.codePrefix}-${targetSettings.nextCodeNumber}`;
        targetSettings.nextCodeNumber++;
      } while (usedTaskCodes.has(lc(task.code)));
      mergeWarnings.push(t('Task code "{0}" was changed to "{1}" because the destination already uses it.', originalCode, task.code));
    }
    usedTaskCodes.add(lc(task.code));
  }

  // a project folder belongs to ONE task: if the destination already has a task using the same folder name, the incoming task loses the link
  const targetFolders = new Set(targetTasks.map((x) => lc(x.folder)).filter(Boolean));
  for (const task of sourceTasks) if (task.folder && targetFolders.has(lc(task.folder))) task.folder = '';

  const tasks = [...targetTasks, ...sourceTasks];

  const history = [];
  const usedHistoryIds = new Set();
  for (const entry of targetHistory) {
    if (usedHistoryIds.has(lc(entry.id))) entry.id = uniqueId(usedHistoryIds);
    else usedHistoryIds.add(lc(entry.id));
    history.push(entry);
  }
  for (const entry of repairHistory(state.history)) {
    if (usedHistoryIds.has(lc(entry.id))) entry.id = uniqueId(usedHistoryIds);
    else usedHistoryIds.add(lc(entry.id));
    if (taskIdMap.has(lc(entry.taskId))) entry.taskId = taskIdMap.get(lc(entry.taskId));
    history.push(entry);
  }
  const sortedHistory = psSort(history, (a, b) => compareValues(a.at, b.at)); // Sort-Object at (not stable, like PowerShell)

  // Today's to-dos: both lists are kept; linked items follow the new ids of the merged tasks
  const targetToday = convertToTodayState(getProp(targetRawTasks, 'today', null), now);
  const sourceToday = convertToTodayState(state.today ?? null, now);
  const todayItems = [...targetToday.items];
  for (const item of sourceToday.items) {
    if (item.taskId) {
      if (!taskIdMap.has(lc(item.taskId))) continue;
      item.taskId = taskIdMap.get(lc(item.taskId));
    }
    todayItems.push(item);
  }
  const oldestRoll = psSort([targetToday.rollDate, sourceToday.rollDate], compareValues)[0];
  const mergedToday = convertToTodayState({ rollDate: oldestRoll, items: todayItems }, now);

  return { settings: targetSettings, tasks, history: sortedHistory, today: mergedToday, warnings: mergeWarnings, lastScoreDay: dateOnly(now) };
}

export { str };
