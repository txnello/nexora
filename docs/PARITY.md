# PARITY - NEXORA 1.0.8 (PowerShell/WPF) vs NEXORA 2.0.0 (Electron)

One row per function, dialog, setting, field, limit, validation, message group, keyboard shortcut, animation, empty state, timer and Windows-specific shell feature of the PowerShell app.

- **Source** is `file:line` inside `D:\MyGit\nexora\src` (the PS tree, read-only). **Electron equivalent** is relative to `nexora-Electron/` (function names carry the line in parentheses where useful).
- **Status** is exactly one of: `done` (equivalent exists and was confirmed by reading the Electron code), `partial` (exists but incomplete or differs), `different-justified` (deliberately different, reason in `docs/DECISIONS.md`), `todo` (not implemented).
- **Verified by** names a real test (`tests/<file> › <test name>`), the selftest (`lib/selftest.js › <check>`), `screenshot review` (the selftest screenshot matrix, `NEXORA_SHOTS`), or `not verified (reason)`. "Not verified" means the code was read and the equivalent found, but no automated check exercises it.
- Installers (NSIS) were only config-validated with `electron-builder --win --dir`; macOS and Linux are unverified.

## Data & files

Source paths are relative to `src/`. Electron paths are relative to `nexora-Electron/`.

| ID | Feature | Source | Electron equivalent | Status | Verified by |
|----|---------|--------|---------------------|--------|-------------|
| DF-01 | Data files `tasks.json`, `settings.json`, `history.json` | Modules/Storage.ps1:6 | lib/storage.js:11 `DATA_FILES` | done | port-1-core.test.js › First launch and persistence: first launch without files creates settings/tasks/history with defaults |
| DF-02 | Create data folder, `Backups`, `Logs` on startup | Modules/Storage.ps1:8-16 | lib/storage.js `FileStore` constructor/`_init` (63) | done | storage.test.js › App.init on an empty folder creates the three files |
| DF-03 | Atomic write (temp file, replace, `.bak` of previous file) | Modules/Storage.ps1:20-32 | lib/storage.js `writeJson` (110) | done | storage.test.js › atomic write keeps a .bak of the previous file |
| DF-04 | No leftover `.tmp` after a write | Modules/Storage.ps1:23-31 | lib/storage.js `writeJson` (110) | done | port-3-lists.test.js › Backup: atomic write: no leftover .tmp file |
| DF-05 | UTF-8 without BOM output; BOM tolerated on read | Modules/Storage.ps1:25, 36 | lib/storage.js `writeJson`, `parseJsonText` (20) | done | storage.test.js › parseJsonText strips BOM and rejects empty / null |
| DF-06 | Strict read: empty file / invalid JSON rejected (`Empty file`, `Invalid JSON`) | Modules/Storage.ps1:34-42 | lib/storage.js `parseJsonText` (20), `readJsonStrict` (28) | done | storage.test.js › parseJsonText strips BOM and rejects empty / null |
| DF-07 | Corrupt file: copy kept in Backups, `.bak` restored with a warning, else start from scratch with a warning | Modules/Storage.ps1:44-76 | lib/storage.js `readJson` (120) | done | storage.test.js › corrupt file: restored from .bak with a warning and the corrupt copy is kept |
| DF-08 | Corrupt `tasks.json`: automatic restore from `.bak` (end to end) | Modules/Storage.ps1:44-76 | lib/storage.js `readJson`; renderer/core/app.js `init` (62) | done | port-3-lists.test.js › Backup: corrupt tasks.json: automatic restore from .bak with warning |
| DF-09 | Missing files / empty JSON: app restarts without errors | Modules/Storage.ps1:44-76 | lib/storage.js `readJson`; renderer/core/app.js `init` | done | port-3-lists.test.js › Backup: missing files and empty JSON: the app restarts without errors |
| DF-10 | Inconsistent JSON repaired on load (unknown status/priority, dates, duplicate codes) | Modules/Tasks.ps1:78-126 | renderer/core/tasks.js `repairTasks` (56) | done | port-3-lists.test.js › Backup: inconsistent JSON data is repaired (nonexistent status/priority, dates, duplicates) |
| DF-11 | `Test-DataDirectoryHasData` (files, `.bak`, any file in Backups) | Modules/Storage.ps1:83-94 | lib/storage.js `hasData` (231) | done | port-4-product.test.js › Product: data folder switch protects existing data, copies current data, and persists the choice |
| DF-12 | `Backup-ExistingDataDirectory` (`Nexora-data-backup-<stamp>`) | Modules/Storage.ps1:96-111 | lib/storage.js `backupExistingFolder` (242) | done | port-4-product.test.js › Product: data folder switch protects existing data, copies current data, and persists the choice |
| DF-13 | `Copy-DataBackups` | Modules/Storage.ps1:113-122 | lib/storage.js `copyBackups` (256) | done | port-4-product.test.js › Product: data folder switch protects existing data, copies current data, and persists the choice |
| DF-14 | `Read-DataDirectoryJson` (file, then `.bak`) | Modules/Storage.ps1:124-131 | lib/storage.js `readFolderJson` (265) | done | port-4-product.test.js › Product: data folder switch protects existing data, copies current data, and persists the choice |
| DF-15 | Merge of two data folders (tasks, settings lists, history, Today) | Modules/Storage.ps1:150-332 | renderer/core/merge.js `mergeAppData` (29) | done | port-2-todos.test.js › Today: survives a reload, a file without the field loads, and a merge keeps the links with the new task ids; port-4-product.test.js › Product: data folder switch protects existing data, copies current data, and persists the choice |
| DF-16 | Merge: unique ids / default setting names | Modules/Storage.ps1:133-148 | renderer/core/merge.js `uniqueId` (17), `isMergeDefaultSettingName` (8) | done | port-4-product.test.js › Product: data folder switch protects existing data, copies current data, and persists the choice |
| DF-17 | Merge: `No task codes remain for merging data.` error | Modules/Storage.ps1 (merge, in 150-332) | renderer/core/merge.js (same message key) | done | not verified (no test exhausts the code range) |
| DF-18 | Switch data folder: modes Overwrite / Keep / Merge, pre-location-change snapshot | Modules/Storage.ps1:334-411 | lib/storage.js `beginSwitch`/`activateSwitch`/`commitSwitch`/`rollbackSwitch` (277-322); renderer/core/app.js `switchDataDirectory` (849) | done | port-4-product.test.js › Product: data folder switch protects existing data, copies current data, and persists the choice |
| DF-19 | Switch data folder: must be outside the application folder | Modules/Storage.ps1:344-346 | lib/storage.js `beginSwitch` (277, error `insideApp`) | done | not verified (no test sets an application root for the switch) |
| DF-20 | Switch data folder: not inside or above the current folder | Modules/Storage.ps1:348-351 | lib/storage.js `beginSwitch` (error `nested`) | done | not verified (no test names this error) |
| DF-21 | Switch data folder: folder in use by another instance refused | Modules/Storage.ps1:353-355 | lib/storage.js `beginSwitch` + `acquireFolderLock` (37) | done | port-4-product.test.js › Product: a folder in use by another instance cannot be selected |
| DF-22 | Switch data folder: rollback to the previous folder when it fails | Modules/Storage.ps1:396-404 | lib/storage.js `rollbackSwitch` (316) | done | port-4-product.test.js › Product: data folder switch protects existing data, copies current data, and persists the choice |
| DF-23 | `New-Snapshot` zip of the three data files, null when no file exists | Modules/Storage.ps1:413-435 | lib/storage.js `createSnapshot` (147) | done | storage.test.js › zip round trip and snapshot listing / restore |
| DF-24 | Snapshot file name `snapshot-<stamp>-<reason>.zip`, reason stripped to `[A-Za-z0-9-]` | Modules/Storage.ps1:417-420 | lib/storage.js `createSnapshot` (147) | done | storage.test.js › zip round trip and snapshot listing / restore |
| DF-25 | `Get-Snapshots` (newest first, reason, size) | Modules/Storage.ps1:437-449 | lib/storage.js `listSnapshots` (167); renderer/core/app.js `getSnapshots` (802) | done | storage.test.js › zip round trip and snapshot listing / restore |
| DF-26 | `Remove-OldSnapshots`: keep last N, never delete manual | Modules/Storage.ps1:451-460 | renderer/core/app.js `removeOldSnapshots` (808) | done | port-3-lists.test.js › Backup: snapshot cleanup: keeps the last N, never manual ones |
| DF-27 | `Invoke-DailySnapshot` (one auto snapshot per day) | Modules/Storage.ps1:462-467 | renderer/core/app.js `invokeDailySnapshot` (817) | done | lib/selftest.js › daily backup exists |
| DF-28 | `Test-BackupArchive` (needs tasks.json, JSON validated, only known names extracted) | Modules/Storage.ps1:469-499 | lib/storage.js `testArchive` (193) | done | port-3-lists.test.js › Backup: invalid archive import is rejected without touching data |
| DF-29 | `Restore-BackupArchive` (pre-import snapshot, replace with `.bak`) | Modules/Storage.ps1:501-520 | lib/storage.js `restoreArchive` (216) | done | port-3-lists.test.js › Backup: full backup export and import (restore) |
| DF-30 | ZIP format compatible with .NET `ZipArchive` backups | Modules/Storage.ps1:3-4, 413-435 | renderer/core/zip.js (`createZip`, `readZip`) | done | storage.test.js › zip round trip and snapshot listing / restore (round trip only; no fixture produced by .NET) |
| DF-31 | `Write-Log` to `Logs\app.log`, `.old` rotation at 1 MB | Modules/Utils.ps1:8-25 | lib/storage.js `log` (96) | done | not verified (no test reads the log) |
| DF-32 | Reload everything from disk after restore/import (`Reload-AppState`) | Modules/Tasks.ps1:198-201 | renderer/core/app.js `init` (62); renderer/main.js `afterReload` | done | port-3-lists.test.js › Backup: full backup export and import (restore) |
| DF-33 | `Initialize-AppState`: repair settings/tasks/history, import owners/projects/clients used by tasks | Modules/Tasks.ps1:143-196 | renderer/core/app.js `init` (62) | done | port-3-lists.test.js › Owners: owners of existing tasks are imported into settings |
| DF-34 | Missing files and schema migrations saved at start | Modules/Tasks.ps1:189-194 | renderer/core/app.js `init` (62) | done | port-1-core.test.js › First launch and persistence: first launch without files creates settings/tasks/history with defaults |
| DF-35 | `Save-Tasks` also runs `Sync-TodayItems` | Modules/Tasks.ps1:9-16 | renderer/core/app.js `saveTasks` (39) | done | port-2-todos.test.js › Today: completing a to-do from its task removes it from Archived; completing the TASK removes all its to-dos from Today and Archived |
| DF-36 | `Save-Settings`, `Save-History` | Modules/Tasks.ps1:7, 18 | renderer/core/app.js `saveTasks`/`saveHistory` (39, 48) | done | port-1-core.test.js › Deletion: JSON save and reload (round-trip) |
| DF-37 | Data folder order: `NEXORA_DATA` > chosen folder > `portable.flag` > default user folder | Modules/AppInfo.ps1:169-178 | lib/paths.js `resolveDataPath` (99) | done | port-4-product.test.js › Product: personal data lives in the user profile folder, never next to the application |
| DF-38 | Default folder `%LOCALAPPDATA%\Nexora` (macOS/Linux user-data equivalents) | Modules/AppInfo.ps1:175-177 | lib/paths.js `defaultDataPath` (39) | done | port-4-product.test.js › Product: personal data lives in the user profile folder, never next to the application (Windows paths only; macOS/Linux unverified) |
| DF-39 | `NEXORA_DATA` override | Modules/AppInfo.ps1:171 | lib/paths.js `resolveDataPath` (100) | done | port-4-product.test.js › Product: personal data lives in the user profile folder, never next to the application |
| DF-40 | `portable.flag` mode (`<app>\Data`) | Modules/AppInfo.ps1:173 | lib/paths.js `resolveDataPath` (103) | done | not verified (no test creates a portable.flag) |
| DF-41 | Path normalization (absolute, trailing slash, drive root) | Modules/AppInfo.ps1:180-187 | lib/paths.js `normalizeDataPath` (30) | done | port-4-product.test.js › Product: the chosen data folder is kept outside the data folders: nothing is written to the default folder and deleting it changes nothing |
| DF-42 | Chosen data folder remembered in `HKCU\Software\Nexora\DataPath` (not inside the default folder) | Modules/AppInfo.ps1:197-209, 230-233 | lib/paths.js `DataPathPointer` (64), absolute `reg.exe` path (54) | done | port-4-product.test.js › Product: the chosen data folder is kept outside the data folders: nothing is written to the default folder and deleting it changes nothing (throw-away key) |
| DF-43 | Pointer on macOS/Linux (`data-path.json`) | n/a (Windows registry only in PS) | lib/paths.js `DataPathPointer` (67) | different-justified | not verified (macOS/Linux unverified) |
| DF-44 | Legacy `data-path.txt` (<= 1.0.5) migrated to the pointer | Modules/AppInfo.ps1:189-228 | lib/paths.js `readSavedPath` (107-125) | done | port-4-product.test.js › Product: a pointer file written by 1.0.5 or earlier is migrated to the registry and the old folder is no longer needed |
| DF-45 | Saved path invalid message (`The saved data folder path is invalid: {0}`) | Modules/AppInfo.ps1:215, 224 | lib/paths.js `readSavedPath` (StoreError `savedPathInvalid`) | done | not verified (no test writes an invalid pointer) |
| DF-46 | `Import-LegacyData`: legacy `<app>\Data` is COPIED, never moved | Modules/AppInfo.ps1:270-287 | lib/paths.js `importLegacyData` (130) | done | port-4-product.test.js › Product: legacy Data folder is COPIED to the new location (original untouched, nothing overwritten) |
| DF-47 | Migrated legacy files load with the current code | Modules/AppInfo.ps1:270-287 | renderer/core/app.js `init` | done | port-4-product.test.js › Product: migrated legacy files load with the current code (compatibility with existing JSON) |
| DF-48 | Version read from `VERSION` (Major.Minor.Patch) | Modules/AppInfo.ps1:159-167 | `package.json` version via `app.getVersion()`; main.js `system:getInfo` (228) | different-justified | port-4-product.test.js › Product: version is Major.Minor.Patch and package.json is the single source; lib/selftest.js › version comes from package.json |
| DF-49 | Per-folder lock (named mutex `Local\NEXORA-<md5>`) | Modules/AppInfo.ps1:235-255 | lib/storage.js `acquireFolderLock` (37), stale lock takeover | different-justified | port-4-product.test.js › Product: a second instance does not open the same data folder (lock file) and a stale lock is taken over |
| DF-50 | Folder picker via `OpenFileDialog` + placeholder file name | UI/Ui.ps1:730-783 | main.js `system:chooseFolder` (239, `openDirectory`) | different-justified | not verified (native dialog, not automatable) |
| DF-51 | `pre-upgrade` snapshot and `lastRunVersion` when the version changes | UI/Ui.ps1:1548-1560 | renderer/core/app.js `invokeVersionCheck` (824) | done | not verified (no test changes the version) |
| DF-52 | Daily snapshot failure is logged, not fatal | UI/Ui.ps1:1597 | renderer/main.js (72) | done | not verified (no test forces a failure) |
| DF-53 | Branding assets (`.ico` with 6 resolutions, PNG/SVG logos, splash) | Assets/Branding/* | renderer/assets/branding/* | done | port-4-product.test.js › Product: branding assets exist and the ICO has the 6 required resolutions |

## Settings & preferences

Defaults, repair rules, limits and validation of `settings.json`.

| ID | Feature | Source | Electron equivalent | Status | Verified by |
|----|---------|--------|---------------------|--------|-------------|
| SP-01 | Default settings object (version 1, preferencesVersion 2) | Modules/Config.ps1:30-69 | renderer/core/config.js `getDefaultSettings` (37) | done | differential.test.js › differential: settings repair / migration (124 cases) |
| SP-02 | Default statuses To do / In progress / Waiting / Blocked / Done with weights 10/10/7/5/10 | Modules/Config.ps1:36-42 | renderer/core/config.js `getDefaultSettings` (37) | done | port-1-core.test.js › Status weight: files of older versions keep weight 10 on every status, including Waiting and Blocked |
| SP-03 | Default priorities Low 1 / Medium 2 / High 3 / Urgent 4 with colors | Modules/Config.ps1:43-48 | renderer/core/config.js `getDefaultSettings` (37) | done | differential.test.js › differential: settings repair / migration (124 cases) |
| SP-04 | Default scoring: weights 35/35/20/10, noDue 40, ageCap 90, urgent 70, decay 9, curve 3 | Modules/Config.ps1:49-56 | renderer/core/config.js `getDefaultSettings` (37) | done | differential.test.js › differential: settings repair / migration (124 cases) |
| SP-05 | Default language `en`, theme `dark`, date `dd/MM/yyyy`, prefix `TSK`, next code 1001, backups 30, autostart on, hide on close on | Modules/Config.ps1:57-67 | renderer/core/config.js `getDefaultSettings` (37) | done | port-4-product.test.js › Language: startup and background preferences persist and default safely |
| SP-06 | Color palette (12 colors) | Modules/Config.ps1:25-28 | renderer/core/config.js `getColorPalette` (33) | done | not verified (palette content not asserted; rendered in the item dialog, screenshot review) |
| SP-07 | Date formats list (5 formats) | Modules/Config.ps1:23 | renderer/core/config.js `DATE_FORMATS` (30) | done | differential.test.js › differential: date formatting in en (5 formats x 64 dates) |
| SP-08 | `Get-BoundedNumber` (clamp, invalid -> default) | Modules/Config.ps1:71-78 | renderer/core/config.js `getBoundedNumber` (79) | done | differential.test.js › differential: settings repair / migration (124 cases) |
| SP-09 | `Get-NormalizedWeights` (largest remainder, sum = 100) | Modules/Config.ps1:80-92 | renderer/core/config.js `getNormalizedWeights` (93) | done | differential.test.js › differential: normalized weights (164 cases) |
| SP-10 | Repair: owners/projects/clients trimmed, case-insensitive dedupe, ids `rf`/`pj`/`cl` + 8 chars | Modules/Config.ps1:100-137 | renderer/core/config.js `repairNamedList` (105), `repairSettings` (120) | done | differential.test.js › differential: settings repair / migration (124 cases) |
| SP-11 | Repair: statuses (id and name required, unique id, color fallback `#6B7280`, weight clamp 1..10, at least one open) | Modules/Config.ps1:139-152 | renderer/core/config.js `repairSettings` (120) | done | port-1-core.test.js › Status weight: settings files: statuses without a weight load as 10 and invalid weights are repaired |
| SP-12 | Repair: priorities (value clamp -1000..1000) | Modules/Config.ps1:154-165 | renderer/core/config.js `repairSettings` (120) | done | differential.test.js › differential: settings repair / migration (124 cases) |
| SP-13 | Repair: scoring bounds noDue 0..100, ageCap 1..3650, urgent 1..100, decay 1..365, curve 0.5..50 | Modules/Config.ps1:167-185 | renderer/core/config.js `repairSettings` (120) | done | differential.test.js › differential: settings repair / migration (124 cases) |
| SP-14 | Repair: language `en`/`it`; default names translated only when not customized | Modules/Config.ps1:10-21, 188-189 | renderer/core/config.js `convertDefaultNames` (17) | done | port-4-product.test.js › Language: custom status names are not renamed by a language change |
| SP-15 | Repair: legacy settings without language migrate to English default names | Modules/Config.ps1:188-189 | renderer/core/config.js `repairSettings` | done | port-4-product.test.js › Language: legacy settings without language migrate to English default names |
| SP-16 | Repair: theme `dark`/`light`, date format, prefix `^[A-Z0-9]{1,10}$` upper-cased | Modules/Config.ps1:190-193 | renderer/core/config.js `repairSettings` | done | differential.test.js › differential: settings repair / migration (124 cases) |
| SP-17 | Repair: nextCodeNumber 1..99999999, userName trimmed, maxBackups 5..500 | Modules/Config.ps1:194-196 | renderer/core/config.js `repairSettings` | done | differential.test.js › differential: settings repair / migration (124 cases) |
| SP-18 | Repair: openOnStartup default true; hideOnClose migration via preferencesVersion | Modules/Config.ps1:197-200 | renderer/core/config.js `repairSettings` | done | port-4-product.test.js › Language: startup and background preferences persist and default safely |
| SP-19 | `Assert-ValidName`: required, max 40, duplicate (status / priority wording) | Modules/Config.ps1:248-257 | renderer/core/config.js `assertValidName` (285) | done | port-1-core.test.js › Statuses: create, rename, recolor status |
| SP-20 | `Assert-ValidScoreValue`: whole number 1..10 | Modules/Config.ps1:259-267 | renderer/core/config.js `assertValidScoreValue` (296) | done | port-1-core.test.js › Status weight: validation, creation with a weight, edit, several statuses sharing one value, closed status stays unranked |
| SP-21 | Status add / update / delete / move | Modules/Config.ps1:269-343 | renderer/core/app.js `addStatus`, `updateStatus`, `removeStatus`, `moveStatus` (142-200) | done | port-1-core.test.js › Statuses: create, rename, recolor status; port-1-core.test.js › Statuses: reorder statuses |
| SP-22 | Status: closing/reopening aligns `completedAt` of its tasks | Modules/Config.ps1:295-305 | renderer/core/app.js `updateStatus` (153) | done | port-1-core.test.js › Statuses: configure which statuses are completed (changes counts) |
| SP-23 | Status: at least one open status; cannot delete the last status | Modules/Config.ps1:292-293, 315-317 | renderer/core/app.js `updateStatus`, `removeStatus` | done | port-1-core.test.js › Statuses: cannot delete/close the last open status |
| SP-24 | Status delete: tasks moved to first status of same kind, snapshot `pre-delete-status` | Modules/Config.ps1:318-331 | renderer/core/app.js `removeStatus` (178) | done | port-1-core.test.js › Statuses: delete a status in use: tasks are moved |
| SP-25 | Owner add / rename (updates tasks) / delete (tasks move to first other owner) / move; max 80 | Modules/Config.ps1:347-405 | renderer/core/app.js `addReferent`...`moveReferent` (225-257) | done | port-3-lists.test.js › Owners: create, rename and reorder owner; port-3-lists.test.js › Owners: renaming and deleting an owner updates the tasks |
| SP-26 | Project add / rename / delete (tasks keep, project cleared) / move; max 80 | Modules/Config.ps1:411-467 | renderer/core/app.js `addProject`...`moveProject` (259-289) | done | port-3-lists.test.js › Projects: create, rename, reorder and validate projects; port-3-lists.test.js › Projects: renaming a project updates its tasks; deleting it keeps the tasks and clears the project |
| SP-27 | Client add / rename / delete / move; max 80 | Modules/Config.ps1:473-529 | renderer/core/app.js `addClient`...`moveClient` (291-323) | done | port-3-lists.test.js › Clients: create, rename, reorder and validate clients; port-3-lists.test.js › Clients: renaming a client updates its tasks; deleting it keeps the tasks and clears only the client |
| SP-28 | Priority level add / edit / delete (tasks to nearest value), snapshot `pre-delete-priority` | Modules/Config.ps1:533-569 | renderer/core/app.js `addPriorityLevel`, `updatePriorityLevel`, `removePriorityLevel` (325-352) | done | port-1-core.test.js › Priority levels: create, edit, delete level (with reassignment) |
| SP-29 | `Set-ScoringWeights` (normalize to 100) | Modules/Config.ps1:573-579 | renderer/core/app.js `setScoringWeights` (362) | done | port-1-core.test.js › Engine: weights: sum always 100 after normalization |
| SP-30 | `Set-ScoringParameters` / `Reset-ScoringDefaults` | Modules/Config.ps1:581-593 | renderer/core/app.js `setScoringParameters`, `resetScoringDefaults` (368, 376) | done | not verified (no test calls these two directly; clamping covered by repair differential) |
| SP-31 | Name required at first run (`Test-UserNamePromptNeeded`), max 80 (`Set-UserNameFromPrompt`) | Modules/Config.ps1:595-607 | renderer/core/app.js `setUserNameFromPrompt` (384) | done | port-2-todos.test.js › First-run name: the name is required: asked while it is empty, empty or too long names are rejected, and the name survives a reload |
| SP-32 | First-run name for settings of older versions without a name | Modules/Config.ps1:595-598 | renderer/core/app.js `testUserNamePromptNeeded` | done | port-2-todos.test.js › First-run name: settings of older versions without a name are asked for it; settings with a name are not |
| SP-33 | `Set-AppStartupPreferences` (openOnStartup, hideOnClose, preferencesVersion 2) | Modules/Config.ps1:609-621 | renderer/core/app.js `setAppStartupPreferences` (392) | done | port-4-product.test.js › Language: startup and background preferences persist and default safely |
| SP-34 | `Set-AppPreferences` validation (theme, date format, prefix, language, backups clamp 5..500) | Modules/Config.ps1:623-641 | renderer/core/app.js `setAppPreferences` (402) | done | port-4-product.test.js › Language: switching to Italian: texts, default names, culture and persistence |
| SP-35 | `Format-AppDate` in the configured format and UI culture | Modules/Config.ps1:206-213 | renderer/core/config.js `formatAppDate` (204) | done | port-3-lists.test.js › Date format: formatting and parsing in the configured format |
| SP-36 | `ConvertFrom-AppDate` (configured format first, then 7 fallback formats) | Modules/Config.ps1:215-225 | renderer/core/config.js `parseAppDate` (256) | done | differential.test.js › differential: date parsing in en |
| SP-37 | `Format-DueHint` (today, tomorrow, in N days, overdue by N days) | Modules/Config.ps1:227-238 | renderer/core/config.js `formatDueHint` (271) | done | port-3-lists.test.js › Date format: relative due-date hint |
| SP-38 | `Get-*ById` lookups | Modules/Config.ps1:242-246 | renderer/core/tasks.js (134-139) | done | port-1-core.test.js › Statuses: create, rename, recolor status |
| SP-39 | Language switch + culture (`Set-Language`, `T`) | Modules/Utils.ps1:86-100 | renderer/core/i18n.js `setLanguage` (26), `t` (75) | done | port-4-product.test.js › Language: switching to Italian: texts, default names, culture and persistence |

## Tasks

Task model, validation limits, CRUD, duplication, reminders, history.

| ID | Feature | Source | Electron equivalent | Status | Verified by |
|----|---------|--------|---------------------|--------|-------------|
| TK-01 | Task link validation: absolute http/https URL, host required, max 2048 | Modules/Tasks.ps1:29-37 | renderer/core/tasks.js `testTaskLink` (14) | done | differential.test.js › differential: task link validation (34 cases) |
| TK-02 | Repair tasks: id/code uniqueness (`-2` suffix), default title `(untitled)`, status/priority fallback | Modules/Tasks.ps1:78-102 | renderer/core/tasks.js `repairTasks` (56) | done | differential.test.js › differential: task repair / migration (80 cases) |
| TK-03 | Repair tasks: dates, reminders >= 0, link/todos cleaned | Modules/Tasks.ps1:98-123 | renderer/core/tasks.js `repairTasks` | done | differential.test.js › differential: task repair / migration (80 cases) |
| TK-04 | Repair tasks: tasks of 1.0.4 (no project/client) load as "no project/client" | Modules/Tasks.ps1:109-111 | renderer/core/tasks.js `repairTasks` | done | port-3-lists.test.js › Compatibility: files written by 1.0.4 (no project / projects keys) load as "no project" and stay intact |
| TK-05 | Repair tasks: project-only version files load as "no client" | Modules/Tasks.ps1:109-111 | renderer/core/tasks.js `repairTasks` | done | port-3-lists.test.js › Compatibility: files with projects but without clients (project-only version) load as "no client" and stay intact |
| TK-06 | Repair history (needs `at`, default type `modificato`) | Modules/Tasks.ps1:128-141 | renderer/core/tasks.js `repairHistory` (114) | done | differential.test.js › differential: history repair (40 cases) |
| TK-07 | Code format `^[A-Za-z0-9][A-Za-z0-9_\-\./]{0,24}$`, required, unique (case-insensitive) | Modules/Tasks.ps1:281-284 | renderer/core/tasks.js `testTaskInput` (196), `isValidTaskCode` (193) | done | differential.test.js › differential: task input validation messages in en (120 cases) |
| TK-08 | Title required, max 200 | Modules/Tasks.ps1:285-287 | renderer/core/tasks.js `testTaskInput` | done | differential.test.js › differential: task input validation messages in en (120 cases) |
| TK-09 | Owner / project / client max 80 | Modules/Tasks.ps1:288-290 | renderer/core/tasks.js `testTaskInput` | done | differential.test.js › differential: task input validation messages in en (120 cases) |
| TK-10 | Description max 10000 | Modules/Tasks.ps1:291 | renderer/core/tasks.js `testTaskInput` | done | differential.test.js › differential: task input validation messages in en (120 cases) |
| TK-11 | Link validation message (HTTP/HTTPS, 2048) | Modules/Tasks.ps1:292 | renderer/core/tasks.js `testTaskInput` | done | port-1-core.test.js › Creation: optional link: validation, persistence, editing, status and duplication |
| TK-12 | To-dos max 100 per task / 200 chars each (validation messages) | Modules/Tasks.ps1:293-297 | renderer/core/tasks.js `testTaskInput`, `TODO_MAX_ITEMS`/`TODO_MAX_LENGTH` (10-11) | done | port-2-todos.test.js › To-do list: to-do limits are enforced |
| TK-13 | Valid status and priority required | Modules/Tasks.ps1:298-299 | renderer/core/tasks.js `testTaskInput` | done | port-1-core.test.js › Creation: validation: empty title/code, duplicate code, invalid status |
| TK-14 | `Get-NextTaskCode` (prefix + max+1, skips used) | Modules/Tasks.ps1:263-273 | renderer/core/tasks.js `getNextTaskCode` (173) | done | differential.test.js › differential: next automatic task code (40 cases); port-1-core.test.js › Creation: progressive automatic code |
| TK-15 | `Get-DefaultTaskInput` (owner = user name, first open status, middle priority) | Modules/Tasks.ps1:303-312 | renderer/core/tasks.js `getDefaultTaskInput` (220) | done | not verified (no test calls it directly; lib/selftest.js › dialog openNewTask opens) |
| TK-16 | `Add-AppTask` (nextCodeNumber bump, history `creato`, completedAt when closed) | Modules/Tasks.ps1:316-345 | renderer/core/app.js `addTask` (419) | done | port-1-core.test.js › Creation: create a valid task |
| TK-17 | `Update-AppTask` (change list in history, `stato` vs `modificato`, completedAt rules) | Modules/Tasks.ps1:347-405 | renderer/core/app.js `updateTask` (451) | done | port-1-core.test.js › Creation: edit task: fields, history, modified date |
| TK-18 | Update keeps to-dos / project / client / link when the input omits them | Modules/Tasks.ps1:355-364 | renderer/core/app.js `updateTask` | done | port-2-todos.test.js › To-do list: editing a task keeps the to-dos unless the input has Todos; a status change keeps them too |
| TK-19 | `Set-AppTaskStatus` | Modules/Tasks.ps1:407-414 | renderer/core/app.js `setTaskStatus` (509) | done | port-3-lists.test.js › Projects: a task keeps its project through create, edit, status change, duplicate and reload |
| TK-20 | `Get-DoneStatus` (default `done` while closed, else first closed) | Modules/Tasks.ps1:416-423 | renderer/core/app.js `getDoneStatus` (520) | done | port-2-todos.test.js › Complete action: picks the default Done status, falls back to another closed status and fails clearly when none exists |
| TK-21 | `Complete-AppTask` (already closed: no change; no closed status: clear error) | Modules/Tasks.ps1:425-434 | renderer/core/app.js `completeTask` (525) | done | port-2-todos.test.js › Complete action: moves a task straight to Done with completion date, history and no ranking score; port-2-todos.test.js › Complete action: on an already completed task changes nothing |
| TK-22 | `Complete-AppTasks` bulk (min 2, skips closed) | Modules/Tasks.ps1:436-452 | renderer/core/app.js `completeTasks` (541) | done | port-2-todos.test.js › Bulk Complete and Reminder: bulk Complete closes every open task and skips the closed ones |
| TK-23 | `Remove-AppTask` (snapshot `pre-delete`, history `eliminato`) | Modules/Tasks.ps1:454-464 | renderer/core/app.js `removeTask` (555) | done | port-1-core.test.js › Deletion: delete task (with safety snapshot) |
| TK-24 | `Remove-AppTasks` bulk (one snapshot, history kept) | Modules/Tasks.ps1:466-485 | renderer/core/app.js `removeTasks` (566) | done | port-1-core.test.js › Deletion: multiple deletion creates a single snapshot and preserves history |
| TK-25 | `Copy-AppTask` (`{0} (copy)`, to-dos copied unchecked, history `duplicato`) | Modules/Tasks.ps1:487-501 | renderer/core/app.js `copyTask` (585) | done | port-1-core.test.js › Creation: duplicate task; port-2-todos.test.js › To-do list: duplicating a task copies the to-do texts, all unchecked |
| TK-26 | `Copy-AppTasks` bulk (unique codes) | Modules/Tasks.ps1:503-513 | renderer/core/app.js `copyTasks` (601) | done | port-1-core.test.js › Creation: multiple duplication preserves data and generates unique codes |
| TK-27 | `Add-TaskReminder` (counter, lastReminderAt, history `sollecito`, refused on closed task) | Modules/Tasks.ps1:773-786 | renderer/core/app.js `addReminder` (612) | done | port-1-core.test.js › Reminders: register reminder: counter, date, score, history |
| TK-28 | `Add-TaskReminders` bulk (skips closed) | Modules/Tasks.ps1:788-812 | renderer/core/app.js `addReminders` (627) | done | port-2-todos.test.js › Bulk Complete and Reminder: bulk Reminder logs one reminder per open task, skips closed ones and changes nothing on bad input |
| TK-29 | `Undo-TaskReminder` | Modules/Tasks.ps1:814-829 | renderer/core/app.js `undoReminder` (650) | done | port-1-core.test.js › Reminders: undo last reminder |
| TK-30 | `Add-HistoryEntry` / `Get-TaskHistory` (newest first) | Modules/Tasks.ps1:205-216 | renderer/core/app.js `addHistoryEntry` (114), `getTaskHistory` (118) | done | port-1-core.test.js › Creation: edit task: fields, history, modified date |
| TK-31 | `Get-Referents` / `Get-Projects` / `Get-Clients` (settings + names used by tasks, sorted unique) | Modules/Tasks.ps1:222-247 | renderer/core/tasks.js (142-157) | done | differential.test.js › differential: owner / project / client lists sorted in en (culture-aware, case-insensitive) |
| TK-32 | `Get-DashboardStats` (open, urgent, overdue, completed, total) | Modules/Tasks.ps1:249-259 | renderer/core/tasks.js `getDashboardStats` (159) | done | port-1-core.test.js › Statuses: completed status: excluded from ranking and open statistics |
| TK-33 | Project/client survive create, edit, status change, duplicate, reload | Modules/Tasks.ps1:316-513 | renderer/core/app.js | done | port-3-lists.test.js › Clients: client and project are independent and both survive edit, status change, duplicate and reload |
| TK-34 | Open task link in the default browser, http/https only | UI/Ui.ps1:406-412 | renderer/ui/shell.js `openTaskLink` (419); main.js `system:openExternal` (231, `safeExternalUrl`) | done | not verified (opens an external browser) |
| TK-35 | Open-link error `The link must be an absolute HTTP or HTTPS URL...` | UI/Ui.ps1:408 | main.js `safeExternalUrl`; renderer locale key | done | not verified (not asserted in a test) |

## Priority engine

Score = P*wP + S*wS + L*wL + A*wA, then multiplied by status weight / 10.

| ID | Feature | Source | Electron equivalent | Status | Verified by |
|----|---------|--------|---------------------|--------|-------------|
| PE-01 | `Get-StatusScoreValue` (missing/invalid = 10, clamp 1..10) | Modules/Priority.ps1:13-21 | renderer/core/priority.js `getStatusScoreValue` (16) | done | port-1-core.test.js › Status weight: a status weight scales the score; a missing weight counts as 10 and changes nothing |
| PE-02 | `Get-PriorityFactor` (min..max normalization, 50 when <= 1 level) | Modules/Priority.ps1:23-32 | renderer/core/priority.js `getPriorityFactor` (24) | done | port-1-core.test.js › Engine: manual priority: min=0, max=100, order respected |
| PE-03 | `Get-DeadlineFactor` (overdue 100, else 95*exp(-days/decay), none = noDueScore) | Modules/Priority.ps1:34-42 | renderer/core/priority.js `getDeadlineFactor` (34) | done | port-1-core.test.js › Engine: due date: overdue >= today > tomorrow > far; no due date = neutral |
| PE-04 | `Get-ReminderFactor` (saturating curve) | Modules/Priority.ps1:44-49 | renderer/core/priority.js `getReminderFactor` (43) | done | port-1-core.test.js › Engine: reminders: increasing, progressive (diminishing returns) and capped |
| PE-05 | `Get-AgeFactor` (capped at ageCapDays) | Modules/Priority.ps1:51-58 | renderer/core/priority.js `getAgeFactor` (49) | done | port-1-core.test.js › Engine: age: grows and stops at the cap |
| PE-06 | `Get-ScoreBreakdown` (weighted sum, status weight, rounding to 1 decimal) | Modules/Priority.ps1:60-80 | renderer/core/priority.js `getScoreBreakdown` (64) | done | differential.test.js › differential: score breakdown, closed / urgent / overdue (400 cases); port-1-core.test.js › Engine: formula: score = weighted sum of factors |
| PE-07 | Factors normalized to 0..100 | Modules/Priority.ps1:5-9 | renderer/core/priority.js | done | port-1-core.test.js › Engine: normalized factors 0..100 |
| PE-08 | Manual priority alone does not decide the score | Modules/Priority.ps1:60-80 | renderer/core/priority.js | done | port-1-core.test.js › Engine: manual priority alone does not determine the score |
| PE-09 | `Get-TaskScore` | Modules/Priority.ps1:82-85 | renderer/core/priority.js `getTaskScore` (85) | done | differential.test.js › differential: score breakdown, closed / urgent / overdue (400 cases) |
| PE-10 | `Test-StatusClosed` | Modules/Priority.ps1:87-92 | renderer/core/priority.js `testStatusClosed` (89) | done | differential.test.js › differential: score breakdown, closed / urgent / overdue (400 cases) |
| PE-11 | `Test-TaskUrgent` (highest priority value or score >= threshold; closed never urgent) | Modules/Priority.ps1:94-105 | renderer/core/priority.js `testTaskUrgent` (96) | done | differential.test.js › differential: score breakdown, closed / urgent / overdue (400 cases) |
| PE-12 | `Test-TaskOverdue` | Modules/Priority.ps1:107-113 | renderer/core/priority.js `testTaskOverdue` (107) | done | differential.test.js › differential: score breakdown, closed / urgent / overdue (400 cases) |
| PE-13 | `Update-AllScores` (closed = null, LastScoreDay) | Modules/Priority.ps1:115-123 | renderer/core/priority.js `updateAllScores` (115) | done | port-1-core.test.js › Statuses: completed status: excluded from ranking and open statistics |
| PE-14 | Changing weights changes ranking | Modules/Priority.ps1:60-80 | renderer/core/app.js `setScoringWeights` | done | port-1-core.test.js › Engine: changing the weights changes the ranking |
| PE-15 | Status weight lowers score; closed status stays unranked | Modules/Priority.ps1:68-71 | renderer/core/priority.js `getScoreBreakdown` | done | port-1-core.test.js › Status weight: validation, creation with a weight, edit, several statuses sharing one value, closed status stays unranked |
| PE-16 | Day change recalculates the ranking (`Test-DayRollover`) | UI/Ui.ps1:1380-1385 | renderer/core/app.js `checkDayRollover` (782) | done | port-2-todos.test.js › Today: at midnight completed items disappear and the others are archived (the linked to-do stays in its task) (Today part); not verified (scores part: no dedicated test) |
| PE-17 | Score color thresholds (>=70 red, >=50 amber, >=30 indigo, else grey; closed grey) | UI/Ui.ps1:58-65 | renderer/core/queries.js `getScoreColorHex` (11) | done | not verified (no test; screenshot review) |
| PE-18 | Score text one decimal `0.0` in the table, `—` when closed | UI/Ui.ps1:123-128 | renderer/core/queries.js `buildTaskRow` (29) | done | not verified (no test; screenshot review) |

## To-dos & Today

Per-task checklists and the Today page (Today / Archived).

| ID | Feature | Source | Electron equivalent | Status | Verified by |
|----|---------|--------|---------------------|--------|-------------|
| TD-01 | To-do limits: 100 items, 200 characters | Modules/Tasks.ps1:40-41 | renderer/core/tasks.js `TODO_MAX_ITEMS`, `TODO_MAX_LENGTH` (10-11) | done | port-2-todos.test.js › To-do list: to-do limits are enforced |
| TD-02 | `ConvertTo-TodoList` (trim, drop blanks, cap, unique ids, bool parse) | Modules/Tasks.ps1:43-63 | renderer/core/tasks.js `convertToTodoList` (26) | done | differential.test.js › differential: to-do lists, signature and counts (81 cases); port-2-todos.test.js › To-do list: to-dos are trimmed, blank ones dropped, ids made unique, and counted |
| TD-03 | `Get-TodoCounts` (done/total, 0/0 when none) | Modules/Tasks.ps1:65-71 | renderer/core/tasks.js `getTodoCounts` (46) | done | port-2-todos.test.js › To-do list: a task without to-dos has an empty list and counts 0/0 |
| TD-04 | `Get-TodoSignature` (change detection) | Modules/Tasks.ps1:73-76 | renderer/core/tasks.js `getTodoSignature` (51) | done | differential.test.js › differential: to-do lists, signature and counts (81 cases) |
| TD-05 | To-dos persist across save/reload; old files without them load | Modules/Tasks.ps1:78-126 | renderer/core/tasks.js `repairTasks` | done | port-2-todos.test.js › To-do list: to-dos survive a save and reload, and old files without them load cleanly |
| TD-06 | `ConvertTo-TodayState` (linked vs standalone, dedupe, rollDate) | Modules/Tasks.ps1:530-563 | renderer/core/tasks.js `convertToTodayState` (242) | done | differential.test.js › differential: Today's state normalization (50 cases) |
| TD-07 | `Get-TodayKey` | Modules/Tasks.ps1:522 | renderer/core/tasks.js `getTodayKey` (235) | done | port-2-todos.test.js › Today: starts empty, a standalone to-do can be added, checked and removed |
| TD-08 | `Resolve-TodayItem` (text/done read from the task for linked items) | Modules/Tasks.ps1:565-576 | renderer/core/tasks.js `resolveTodayItem` (279) | done | port-2-todos.test.js › Today: a linked to-do is not a copy: it stays in the task, and completing it in either place completes it in both |
| TD-09 | `Sync-TodayItems` (drop items of deleted/completed tasks or removed to-dos) | Modules/Tasks.ps1:578-592 | renderer/core/tasks.js `syncTodayItems` (295) | done | port-2-todos.test.js › Today: deleting a task or one of its to-dos removes the linked items |
| TD-10 | `Invoke-TodayRoll` (midnight: done disappear, others archived) | Modules/Tasks.ps1:594-612 | renderer/core/tasks.js `rollToday` (309); app.js `rollToday` (668) | done | port-2-todos.test.js › Today: at midnight completed items disappear and the others are archived (the linked to-do stays in its task) |
| TD-11 | `Get-TodayItems` (today / archived, insertion order) | Modules/Tasks.ps1:614-625 | renderer/core/tasks.js `getTodayItems` (329) | done | port-2-todos.test.js › Today: starts empty, a standalone to-do can be added, checked and removed |
| TD-12 | `Add-TodayItem` (required text `Type the to-do first.`, max 200) | Modules/Tasks.ps1:627-636 | renderer/core/app.js `addTodayItem` (676) | done | port-2-todos.test.js › Today: starts empty, a standalone to-do can be added, checked and removed |
| TD-13 | `Get-EligibleTodos` (open to-do, open task, not already in Today) | Modules/Tasks.ps1:638-651 | renderer/core/tasks.js `getEligibleTodos` (341) | done | port-2-todos.test.js › Today: only open to-dos of open tasks can be picked, and one already in Today is not offered again |
| TD-14 | `Add-TodayLinkedItems` (restores archived link, errors for closed task / done to-do) | Modules/Tasks.ps1:653-677 | renderer/core/app.js `addTodayLinkedItems` (687) | done | port-2-todos.test.js › Today: a linked to-do is not a copy: it stays in the task, and completing it in either place completes it in both |
| TD-15 | `Set-TodayItemDone` (linked: changes the task to-do, history entry) | Modules/Tasks.ps1:679-693 | renderer/core/app.js `setTodayItemDone` (711) | done | port-2-todos.test.js › Today: a linked to-do is not a copy: it stays in the task, and completing it in either place completes it in both |
| TD-16 | `Move-ListItemById` (drop after when moving down, before when moving up) | Modules/Tasks.ps1:695-709 | renderer/core/tasks.js `moveListItemById` (358) | done | port-2-todos.test.js › Today: reordering (drag & drop): an item takes the place of the one it is dropped on, and the order is stored |
| TD-17 | `Move-TodayItem` | Modules/Tasks.ps1:711-715 | renderer/core/app.js `moveTodayItem` (725) | done | port-2-todos.test.js › Today: reordering (drag & drop): an item takes the place of the one it is dropped on, and the order is stored |
| TD-18 | `Set-TodayItemText` (linked: renames the task to-do + history) | Modules/Tasks.ps1:717-738 | renderer/core/app.js `setTodayItemText` (730) | done | port-2-todos.test.js › Today: renaming a to-do from Today: standalone changes its text, a linked one renames the task's to-do (and the task's rename shows in Today) |
| TD-19 | `Remove-TodayItem` (linked to-do stays in its task) | Modules/Tasks.ps1:740-747 | renderer/core/app.js `removeTodayItem` (752) | done | port-2-todos.test.js › Today: starts empty, a standalone to-do can be added, checked and removed |
| TD-20 | `Restore-TodayItems` (one / all) | Modules/Tasks.ps1:749-760 | renderer/core/app.js `restoreTodayItems` (760) | done | port-2-todos.test.js › Today: archived items can be restored (one or all) and deleted (one or all); restored ones are archived again next midnight |
| TD-21 | `Remove-ArchivedTodayItems` (one / all) | Modules/Tasks.ps1:762-769 | renderer/core/app.js `removeArchivedTodayItems` (772) | done | port-2-todos.test.js › Today: archived items can be restored (one or all) and deleted (one or all); restored ones are archived again next midnight |
| TD-22 | Completing a task removes its to-dos from Today and Archived | Modules/Tasks.ps1:578-592 | renderer/core/tasks.js `syncTodayItems` | done | port-2-todos.test.js › Today: completing a to-do from its task removes it from Archived; completing the TASK removes all its to-dos from Today and Archived |
| TD-23 | Today survives reload / file without the field / merge keeps links | Modules/Tasks.ps1:530-563; Storage.ps1:150-332 | renderer/core/tasks.js; renderer/core/merge.js | done | port-2-todos.test.js › Today: survives a reload, a file without the field loads, and a merge keeps the links with the new task ids |
| TD-24 | Today page layout: input + Add + "Add from tasks…" + Archived button | UI/Ui.ps1:565-575, 688-696; MainWindow.xaml:327-340 | renderer/ui/today.js `buildTodayView` (14) | done | lib/selftest.js › layout view today; screenshot review |
| TD-25 | Today title/subtitle `{date} · {0} to do, {1} done` | UI/Ui.ps1:575-581 | renderer/ui/today.js `refreshToday` (69) | done | not verified (no text assertion; screenshot review) |
| TD-26 | Today row: grip, checkbox, strikethrough + opacity 0.55 when done, source line `CODE · title` | UI/Ui.ps1:585-653 | renderer/ui/today.js `refreshToday` (69-118) | done | screenshot review |
| TD-27 | Today row: remove button (tooltip differs for linked vs standalone) | UI/Ui.ps1:602-605 | renderer/ui/today.js | done | not verified (no UI click test) |
| TD-28 | Today: double-click name edits in place (Enter saves, Esc cancels, blur saves, max 200) | UI/Ui.ps1:631-636, 665-669; UI/Theme.ps1:166-198 | renderer/ui/taskdialog.js `startInlineEdit` (70); today.js (110) | done | not verified (no UI test for inline edit) |
| TD-29 | Today: edit button for touch (no double-click) | n/a | renderer/ui/today.js (110) added for responsive, no PS counterpart | done | not verified (touch device not available) |
| TD-30 | Today: drag the grip to reorder (`nexora/today-todo`) | UI/Theme.ps1:133-164; Ui.ps1:622, 690 | renderer/ui/taskdialog.js `makeReorderable` (99); today.js | done | not verified (HTML5 drag not automated; model covered by port-2-todos.test.js › Today: reordering (drag & drop): an item takes the place of the one it is dropped on, and the order is stored) |
| TD-31 | Today: Enter in the input adds the to-do; input hint hides when typing | UI/Ui.ps1:691-693 | renderer/ui/today.js (40) | done | not verified (no UI test) |
| TD-32 | Today: Archived mode (title `Archived to-dos`, subtitle, back button, Restore all / Delete all, row restore/delete) | UI/Ui.ps1:568-600, 695-709 | renderer/ui/today.js (45-110) | done | lib/selftest.js › layout view today (view only); screenshot review |
| TD-33 | Today: `Archived ({0})` count label | UI/Ui.ps1:573 | renderer/ui/today.js (76) | done | not verified (no text assertion) |
| TD-34 | Today: Restore all toast `{0} to-dos restored to today` | UI/Ui.ps1:697-701 | renderer/ui/today.js (52) | done | not verified (no UI test) |
| TD-35 | Today: Delete all confirmation `Delete {0} archived to-dos?` + toast `{0} to-dos deleted` | UI/Ui.ps1:702-709 | renderer/ui/today.js (57-59) | done | not verified (no UI test) |
| TD-36 | Today: "Add from tasks" toast `{0} to-dos added to today` | UI/Ui.ps1:680-686 | renderer/ui/today.js (46) | done | not verified (no UI test) |
| TD-37 | Today empty states (`Nothing to do today` / `No archived to-dos` + texts) | UI/Ui.ps1:655-662 | renderer/ui/today.js (120-121) | done | screenshot review |
| TD-38 | Today row shows `archived on {0}` for archived items | UI/Ui.ps1:641-644 | renderer/ui/today.js | done | not verified (no text assertion) |
| TD-39 | Archived is reached from the Today page, no menu entry of its own | UI/Ui.ps1:551 | renderer/ui/today.js `resetTodayMode` (65); shell.js `setView` | done | not verified (no UI test) |
| TD-40 | To-do picker dialog: search (code, title, to-do text), grouped by task, ticks survive searches | UI/Dialogs.ps1:220-286 | renderer/ui/taskdialog.js `showTodoPicker` (472) | done | lib/selftest.js › dialog openPicker opens |
| TD-41 | To-do picker: count `{0} selected`, Add disabled until a tick, empty-state messages | UI/Dialogs.ps1:277-286 | renderer/ui/taskdialog.js `showTodoPicker` | done | not verified (no UI test; screenshot review) |
| TD-42 | To-do picker: Esc closes | UI/Dialogs.ps1:237 | renderer/ui/common.js `modal` (14) | done | lib/selftest.js › Esc closes the dialogs |
| TD-43 | Task dialog to-do editor: add (Enter without Ctrl), check, remove, count `done/total`, `—` when empty | UI/Dialogs.ps1:540-628 | renderer/ui/taskdialog.js (340-380) | done | not verified (no UI test; lib/selftest.js › dialog openTask opens) |
| TD-44 | Task dialog to-do editor: drag reorder (`nexora/task-todo`), double-click edit | UI/Dialogs.ps1:553-611 | renderer/ui/taskdialog.js `makeReorderable`, `startInlineEdit` | done | not verified (HTML5 drag not automated) |
| TD-45 | Task dialog: a to-do typed but not added is kept on save | UI/Dialogs.ps1:643 | renderer/ui/taskdialog.js `save` (~440) | done | not verified (no UI test) |
| TD-46 | Task dialog: adding more than 100 to-dos throws `A task can have at most {0} to-dos.` | UI/Dialogs.ps1:624 | renderer/ui/taskdialog.js `addTodoFromInput` | done | not verified (no UI test; model limit covered by port-2-todos.test.js › To-do list: to-do limits are enforced) |
| TD-47 | To-do column in the table (`done/total` or `—`, tooltip, sort by ratio) | UI/Ui.ps1:110-118 | renderer/core/queries.js `buildTaskRow` (29) | done | not verified (no test; screenshot review) |

## Dashboard & views

Main window navigation, filters, table, shortcuts, empty states.

| ID | Feature | Source | Electron equivalent | Status | Verified by |
|----|---------|--------|---------------------|--------|-------------|
| DV-01 | Nine views: Dashboard, Today, All tasks, My tasks, By owner, By client, By project, Completed, Settings | UI/Ui.ps1:340-368, 1430-1439 | renderer/core/queries.js `VIEWS` (9); renderer/ui/shell.js `setView` (180) | done | lib/selftest.js › layout view dashboard ... lib/selftest.js › layout view settings (every view renders) |
| DV-02 | View titles | UI/Ui.ps1:352-353 | renderer/core/queries.js `viewTitle` (169) | done | screenshot review |
| DV-03 | View subtitles ({0} open tasks · automatically sorted by urgency, etc.) | UI/Ui.ps1:250-258 | renderer/core/queries.js `viewSubtitle` (178) | done | not verified (no text assertion; screenshot review) |
| DV-04 | Settings subtitle `Customize statuses, priorities, calculation engine and backups` | UI/Ui.ps1:361 | renderer/ui/shell.js `setView` | done | screenshot review |
| DV-05 | Dashboard: only open tasks; quick filter urgent / overdue | UI/Ui.ps1:160-164 | renderer/core/queries.js `getVisibleRows` (95) | done | lib/selftest.js › dashboard lists the 5 open tasks |
| DV-06 | My tasks: owner = user name (case-insensitive) | UI/Ui.ps1:165 | renderer/core/queries.js `getVisibleRows` | done | not verified (no test) |
| DV-07 | By owner / project / client: open tasks only, grouped | UI/Ui.ps1:166-168, 192-194 | renderer/core/queries.js `getVisibleRows`, `sortRows` (140) | done | lib/selftest.js › layout view byref |
| DV-08 | Completed view: closed tasks only | UI/Ui.ps1:169 | renderer/core/queries.js `getVisibleRows` | done | lib/selftest.js › layout view done |
| DV-09 | Four stat cards (Open, Urgent, Overdue, Completed) with counts | UI/Ui.ps1:221-230; MainWindow.xaml:97-127 | renderer/ui/shell.js (99-104); tasks.js `getDashboardStats` | done | screenshot review |
| DV-10 | Cards are quick filters (Open clears, Urgent/Overdue toggle, Completed goes to Completed view); active card highlighted | UI/Ui.ps1:226-228, 1442-1445 | renderer/ui/shell.js (99-104) | done | not verified (no UI click test) |
| DV-11 | Stats panel shown on Dashboard only | UI/Ui.ps1:349-350 | renderer/ui/shell.js `setView` | done | screenshot review |
| DV-12 | Search box (code, title, owner, project, client; ordinal ignore-case; Ctrl+F) | UI/Ui.ps1:177-180 | renderer/core/queries.js `getVisibleRows`; shell.js (search input) | done | lib/selftest.js › search across 2000 tasks |
| DV-13 | Search hint placeholder | UI/Ui.ps1:1448-1451 | renderer/ui/shell.js (placeholder) | done | screenshot review |
| DV-14 | Five filter combos (status, priority, client, project, owner) with "All …" entries, selection kept on refresh | UI/Ui.ps1:311-331 | renderer/ui/shell.js `updateFilterCombos` (207) | done | not verified (no UI test; screenshot review) |
| DV-15 | Filters reset when the view changes | UI/Ui.ps1:356-358 | renderer/ui/shell.js `setView` (180) | done | not verified (no UI test) |
| DV-16 | Clear button (search, five filters, quick filter, manual sort) | UI/Ui.ps1:1455-1462 | renderer/ui/shell.js `clearFilters` (230) | done | not verified (no UI test) |
| DV-17 | Action buttons Open / Reminder / Complete / Duplicate / Delete | UI/Ui.ps1:285-309; MainWindow.xaml:154-168 | renderer/ui/shell.js (act buttons), `updateActionButtons` (376); queries.js `actionState` (214) | done | not verified (actionState has no dedicated test; screenshot review) |
| DV-18 | Button enablement: Edit needs one selected; Reminder/Complete need an open task (selected or >=1 open among 2+ ticked) | UI/Ui.ps1:287-308 | renderer/core/queries.js `actionState` (214) | done | not verified (no dedicated test) |
| DV-19 | Button tooltips change to bulk wording with 2+ ticked rows | UI/Ui.ps1:294-307 | renderer/core/queries.js `actionState` | done | not verified (no text assertion) |
| DV-20 | Table columns: Bulk, Code, Title, Client, Project, Owner, Status, Priority, Due, To-do, Reminders, Score, Completed, Link | UI/Ui.ps1:32-33; MainWindow.xaml:198-310 | renderer/ui/shell.js `COLS` (27) | done | screenshot review |
| DV-21 | Row: description tooltip on title, first description line snippet (110 chars + …) | UI/Ui.ps1:85-92 | renderer/core/queries.js `buildTaskRow`; shell.js `buildRow` (312) | done | not verified (no text assertion; screenshot review) |
| DV-22 | Row placeholders `—` for empty owner/project/client/due | UI/Ui.ps1:93-95, 106 | renderer/core/queries.js `buildTaskRow` | done | screenshot review |
| DV-23 | Status and priority pills with tinted background | UI/Ui.ps1:99-100 | renderer/core/queries.js `tintHex` (20); shell.js `pill` | done | screenshot review |
| DV-24 | Due date text + relative hint (not for closed); overdue in red | UI/Ui.ps1:101-106 | renderer/core/queries.js `buildTaskRow`; shell.js | done | screenshot review |
| DV-25 | Reminder cell with tooltip `Last reminder: …` / `No reminders` | UI/Ui.ps1:119-122 | renderer/core/queries.js `buildTaskRow` | done | not verified (no text assertion) |
| DV-26 | Completed-on cell `dateFormat HH:mm` | UI/Ui.ps1:132-135 | renderer/core/queries.js `buildTaskRow` | done | screenshot review |
| DV-27 | Row state (closed / overdue / urgent / normal) styling | UI/Ui.ps1:136 | renderer/core/queries.js `buildTaskRow`; shell.js (`state-` class) | done | screenshot review |
| DV-28 | Link button (opens the URL) shown only when a link exists | UI/Ui.ps1:88-89; MainWindow.xaml:294-310 | renderer/ui/shell.js `buildRow` | done | not verified (opens an external browser) |
| DV-29 | Group header row with icon (shop/folder/person) and count | UI/Ui.ps1:96-98, 355; MainWindow.xaml:184-197 | renderer/ui/shell.js `drawRows` (286), `groupIcon` (284) | done | screenshot review |
| DV-30 | Default sort: closed last, score desc, due asc, code asc (Completed view: completedAt desc, updatedAt desc) | UI/Ui.ps1:207-218 | renderer/core/queries.js `sortRows` (140) | done | not verified (no test; lib/selftest.js › dashboard lists the 5 open tasks only counts rows) |
| DV-31 | Header click sort, previous manual sort kept across refresh, grouped sort keeps Group first | UI/Ui.ps1:196-205, 1498 | renderer/ui/shell.js `sortBy` (242); queries.js `sortRows` | partial | not verified (single-column sort only: WPF also supports Shift+click multi-column sort) |
| DV-32 | Shift+click multi-column sort | UI/Ui.ps1:196-205 (WPF DataGrid default) | renderer/ui/shell.js `sortBy` (242) replaces the sort with one column | todo | not verified (not implemented) |
| DV-33 | Column reorder by drag (`CanUserReorderColumns`) | UI/MainWindow.xaml:181 | none (fixed column order) | todo | not verified (not implemented) |
| DV-34 | Column resize by drag (WPF DataGrid default) | UI/MainWindow.xaml:179-310 (default) | none (fixed widths in renderer/styles/app.css:191) | todo | not verified (not implemented) |
| DV-35 | Selection kept across refresh | UI/Ui.ps1:236, 243-246 | renderer/ui/shell.js `refreshTasks` (250) | done | not verified (no UI test) |
| DV-36 | Single selection; double-click opens the task; Enter edits, Delete deletes | UI/Ui.ps1:1499-1505 | renderer/ui/shell.js `buildRow` (dblclick), `onTableKey` (356) | done | not verified (no UI key test) |
| DV-37 | Arrow-key navigation between rows | WPF DataGrid default | renderer/ui/shell.js `onTableKey` (356) | done | not verified (no UI key test) |
| DV-38 | Bulk checkbox column (tick tasks; Reminder/Complete/Duplicate/Delete act on the ticked ones when 2+) | UI/Ui.ps1:398-404, 1480-1492; MainWindow.xaml:198-205 | renderer/ui/shell.js `buildRow`, `checkedIds`, `multiple` (373-376) | done | not verified (no UI click test) |
| DV-39 | Bulk cell hit area: only the 13 px checkbox in PS; Electron makes the whole 42 px cell toggle the box | UI/MainWindow.xaml:198-205 | renderer/ui/shell.js (334-335) `td.c-bulk` click -> `check.click()`; DECISIONS D | done | not verified (implemented in code (found by grep) but no UI click test covers it; the brief listed it as not implemented) |
| DV-40 | Row context menu: Open/edit, Log reminder, Complete, Change status (submenu), Duplicate, Delete | UI/Ui.ps1:514-547, 1506-1525 | renderer/ui/shell.js `showRowMenu` (397) | done | not verified (no UI test; screenshot review) |
| DV-41 | Context menu: right-click selects the row; no menu on empty area | UI/Ui.ps1:1508-1512 | renderer/ui/shell.js `buildRow` (contextmenu) | done | not verified (no UI test) |
| DV-42 | Status change from menu: toast `CODE → status` | UI/Ui.ps1:463-468 | renderer/ui/shell.js `setStatus` (452) | done | not verified (no UI test) |
| DV-43 | Actions with toasts: created, deleted, duplicated, reminder #N, completed | UI/Ui.ps1:414-468 | renderer/ui/shell.js `newTask`...`completeTask` (421-452) | done | not verified (no UI test) |
| DV-44 | Delete confirmation `Delete task {0}?` (danger, warn icon, "A safety backup is created first") | UI/Ui.ps1:424-432 | renderer/ui/shell.js `deleteTask` (425) | done | lib/selftest.js › dialog openMessage opens |
| DV-45 | Bulk delete confirmation `Delete {0} selected tasks?` + toast `{0} tasks deleted` | UI/Ui.ps1:470-477 | renderer/ui/shell.js `bulkDelete` (458) | done | not verified (no UI test) |
| DV-46 | Bulk reminder/complete toast with `({0} already closed, skipped)` | UI/Ui.ps1:479-501 | renderer/core/queries.js `bulkResultText` (240) | done | not verified (no text assertion) |
| DV-47 | Bulk duplicate selects last copy and scrolls to it; toast `{0} tasks duplicated` | UI/Ui.ps1:503-512 | renderer/ui/shell.js `bulkDuplicate` (472) | done | not verified (no UI test) |
| DV-48 | Duplicate selects and scrolls to the new row | UI/Ui.ps1:434-443 | renderer/ui/shell.js `duplicateTask` (432) | done | not verified (no UI test) |
| DV-49 | `Ctrl+N` new task (not in Settings) | UI/Ui.ps1:1534 | renderer/ui/shell.js `installGlobalHandlers` (482) | done | not verified (no UI key test) |
| DV-50 | `Ctrl+F` focus search (not in Settings / Today) | UI/Ui.ps1:1535 | renderer/ui/shell.js `installGlobalHandlers` | done | not verified (no UI key test) |
| DV-51 | `F5` day rollover check + refresh | UI/Ui.ps1:1536 | renderer/ui/shell.js `installGlobalHandlers` | done | not verified (no UI key test) |
| DV-52 | Empty state: `No tasks yet` + Create button | UI/Ui.ps1:268-271 | renderer/core/queries.js `tableMessages` (192); shell.js (empty) | done | screenshot review |
| DV-53 | Empty state: `No results` (filters active) | UI/Ui.ps1:272-273 | renderer/core/queries.js `tableMessages` | done | screenshot review |
| DV-54 | Empty state: `No completed tasks` / `No tasks assigned to you` / `All done!` | UI/Ui.ps1:274-280 | renderer/core/queries.js `tableMessages` | done | screenshot review |
| DV-55 | Info bar on My tasks when no user name is set | UI/Ui.ps1:259-263 | renderer/core/queries.js `tableMessages`; shell.js (270) | done | not verified (no test) |
| DV-56 | Sidebar with nine nav buttons, tooltips, theme / About / Donate buttons | MainWindow.xaml:15-70 | renderer/ui/shell.js `buildShell` (53) | done | screenshot review |
| DV-57 | Sidebar compact (icons only) below 1020 px | UI/Ui.ps1:370-379 | renderer/styles/app.css:289-291 | done | screenshot review |
| DV-58 | Column visibility by window width (Client 1420, Project 1300, Owner 1180, Reminders 1050, To-do 1000, Priority 880) | UI/Ui.ps1:380-388 | renderer/styles/app.css:161-169, 213-218 | done | screenshot review |
| DV-59 | Column hidden in the view it duplicates (Client in By client, etc.); Score hidden / Completed shown in Completed view | UI/Ui.ps1:381-387 | renderer/styles/app.css:167-169; shell.js (data-view) | done | screenshot review |
| DV-60 | Theme toggle button text `Light theme` / `Dark theme` | UI/Ui.ps1:1298-1301 | renderer/ui/shell.js `updateThemeButton` (161) | done | lib/selftest.js › theme light |
| DV-61 | Dark / light themes (brush sets) | UI/Theme.ps1:1-67; Styles.xaml | renderer/styles/app.css (`data-theme`); shell.js `applyTheme` (158) | done | lib/selftest.js › theme dark; screenshot review |
| DV-62 | Donate button (heart, opens Ko-fi) | MainWindow.xaml:21-26; Dialogs.ps1:16-18 | renderer/ui/common.js `donateButton` (199); main.js `system:openDonate` (232) | done | not verified (opens an external browser) |
| DV-63 | Donate button animated sheen | MainWindow.xaml:21-26 / Styles.xaml (DonateButton) | renderer/styles/app.css:270-272 `beam` (respects reduced motion) | done | screenshot review |
| DV-64 | Toast bar (3.4 s, ok/error icon, bottom) | UI/Ui.ps1:48-56, 1412-1414 | renderer/ui/shell.js `showToast` (39, 3400 ms) | done | not verified (no test of the timer) |
| DV-65 | Rounded corners on the table clip | UI/Ui.ps1:1395-1404 | renderer/styles/app.css (`.table-card` radius) | different-justified | screenshot review |
| DV-66 | Row virtualization (`EnableRowVirtualization`) | UI/MainWindow.xaml:181 | renderer/ui/shell.js `drawRows` (286): pagination 150 rows, "Show more" +300 | different-justified | lib/selftest.js › long list is paginated |
| DV-67 | 2000 tasks draw and search within time limits | n/a (WPF virtualization) | renderer/ui/shell.js; selftest seed | different-justified | lib/selftest.js › search across 2000 tasks; lib/selftest.js › seeding + drawing 2000 tasks |
| DV-68 | Window default 1700x820, minimum 780x540 | UI/MainWindow.xaml:3 | main.js (84) | done | not verified (window size not asserted) |

## Dialogs

Every modal window of the PS app.

| ID | Feature | Source | Electron equivalent | Status | Verified by |
|----|---------|--------|---------------------|--------|-------------|
| DG-01 | Message / confirmation dialog (title, optional text, icon: info/warn/ok/error, danger button style) | UI/Dialogs.ps1:53-76; MessageDialog.xaml | renderer/ui/common.js `showMessage` (75) | done | lib/selftest.js › dialog openMessage opens |
| DG-02 | Yes/No order: PS shows No then Yes (WPF), Electron shows Yes on the left, No on the right | UI/Dialogs.ps1:68-71; MessageDialog.xaml | renderer/ui/common.js `showMessage` (`.dlg-actions.yesno`) | different-justified | lib/selftest.js › confirmation dialogs: Yes on the left, No on the right |
| DG-03 | Enter = Yes (default button), Esc = No (cancel button) | UI/Dialogs.ps1:68-70 | renderer/ui/common.js `showMessage` (91) | done | lib/selftest.js › confirmation dialogs: initial focus on Yes (Enter = Yes) |
| DG-04 | Single-button message when no `No` label (Esc = OK) | UI/Dialogs.ps1:68 | renderer/ui/common.js `showMessage` | done | not verified (no test) |
| DG-05 | Dialog owner / centering | UI/Dialogs.ps1:3-25 | renderer/ui/common.js `modal` (14) (HTML `<dialog>`) | different-justified | screenshot review |
| DG-06 | Item dialog (status / priority / owner / project / client / welcome) | UI/Dialogs.ps1:80-155; ItemDialog.xaml | renderer/ui/common.js `showItemDialog` (102) | done | lib/selftest.js › dialog openItem opens |
| DG-07 | Item dialog: name max 40 (80 for owner/project/client/user name) | UI/Dialogs.ps1:82, 91 | renderer/ui/common.js `showItemDialog` (104 `maxLength`) | done | not verified (no UI test) |
| DG-08 | Item dialog: numeric value field (priority value; status weight 1-10 integer with label) | UI/Dialogs.ps1:93, 127-138 | renderer/ui/common.js `showItemDialog` (105), `parseNumber` (168) | done | not verified (no UI test; model covered by port-1-core.test.js › Status weight: validation, creation with a weight, edit, several statuses sharing one value, closed status stays unranked) |
| DG-09 | Item dialog: color palette (12 swatches) + hex field + preview | UI/Dialogs.ps1:96-113 | renderer/ui/common.js (112) | done | screenshot review |
| DG-10 | Item dialog: `Closed` checkbox for statuses | UI/Dialogs.ps1:94 | renderer/ui/common.js `showItemDialog` | done | not verified (no UI test) |
| DG-11 | Item dialog: hint text and custom Cancel label (welcome dialog: `Exit NEXORA`) | UI/Dialogs.ps1:88-89 | renderer/ui/common.js `showItemDialog` | done | lib/selftest.js › welcome dialog on first run |
| DG-12 | Item dialog: errors (`The name is required.`, `The color must be in #RRGGBB format`, numeric value, range) with red field | UI/Dialogs.ps1:120-149 | renderer/ui/common.js `showItemDialog` (`setInvalid`, error line) | done | not verified (no UI test) |
| DG-13 | Item dialog: duplicate-name errors mark the name field invalid | UI/Dialogs.ps1:143-146 | renderer/ui/common.js `showItemDialog` | done | not verified (no UI test) |
| DG-14 | Item dialog: name focused and selected on open; Enter saves | UI/Dialogs.ps1:151 | renderer/ui/common.js (162) | done | not verified (no UI test) |
| DG-15 | Data-folder choice dialog: Overwrite / Keep / Merge / Cancel with tooltips | UI/Dialogs.ps1:27-49; DataFolderChoiceDialog.xaml | renderer/ui/common.js `showDataFolderChoice` (177) | done | lib/selftest.js › dialog openFolderChoice opens |
| DG-16 | Task dialog (create / edit) | UI/Dialogs.ps1:290-538; TaskDialog.xaml | renderer/ui/taskdialog.js `showTaskDialog` (138) | done | lib/selftest.js › dialog openNewTask opens; lib/selftest.js › dialog openTask opens |
| DG-17 | Task dialog: new task hides side panel and Delete; edit shows them; title `{0} · edit task` | UI/Dialogs.ps1:311-340 | renderer/ui/taskdialog.js `showTaskDialog` | done | screenshot review |
| DG-18 | Task dialog size 660 (new) / 800 high | UI/Dialogs.ps1:339-341 | renderer/styles/dialogs.css | different-justified | screenshot review |
| DG-19 | Task dialog fields: code (max 25, mono), title (max 200), description, link (max 2048), due date | UI/Dialogs.ps1:315, 480-482 | renderer/ui/taskdialog.js (148-157 `maxLength`) | done | screenshot review |
| DG-20 | Task dialog: owner / project / client / status / priority combos with `(no …)` first entry | UI/Dialogs.ps1:157-216, 342-353 | renderer/ui/taskdialog.js (228, 278-279) | done | not verified (no UI test) |
| DG-21 | Task dialog: `Create new status… / priority level… / owner… / project… / client…` entries open the item dialog and select the new item | UI/Dialogs.ps1:366-475 | renderer/ui/taskdialog.js (243-249, 281-321) | done | not verified (no UI test) |
| DG-22 | Task dialog: current owner/project/client not in lists is still shown | UI/Dialogs.ps1:168-170, 186-188, 211-213 | renderer/ui/taskdialog.js `nameItems` | done | not verified (no UI test) |
| DG-23 | Task dialog: due-date text field in the configured format with `e.g. <today>` placeholder | UI/Dialogs.ps1:354-355 | renderer/ui/taskdialog.js (157) | done | not verified (no UI test) |
| DG-24 | Task dialog: quick buttons Today / Tomorrow / +7 days / None | UI/Dialogs.ps1:488-491 | renderer/ui/taskdialog.js (197-200) | done | not verified (no UI test) |
| DG-25 | Task dialog: calendar popup (replaces WPF Calendar; Sunday-first in en, Monday-first in it) | UI/Dialogs.ps1:492-506 | renderer/ui/taskdialog.js `openCalendar` (16) | different-justified | not verified (no UI test; screenshot review) |
| DG-26 | Task dialog: Esc closes the calendar first, then the dialog | UI/Dialogs.ps1:529 | renderer/ui/taskdialog.js (51); common.js `modal` | done | not verified (no UI key test) |
| DG-27 | Task dialog: `Ctrl+Enter` saves | UI/Dialogs.ps1:530 | renderer/ui/taskdialog.js (463) | done | not verified (no UI key test) |
| DG-28 | Task dialog: Esc closes without saving | UI/Dialogs.ps1:529 | renderer/ui/common.js `modal` (14) | done | lib/selftest.js › Esc closes the dialogs |
| DG-29 | Task dialog: title focused on new task | UI/Dialogs.ps1:532 | renderer/ui/taskdialog.js (464) | done | not verified (no UI test) |
| DG-30 | Task dialog: side panel score (one decimal) and bar | UI/Dialogs.ps1:690-692 | renderer/ui/taskdialog.js (386-399) | done | screenshot review |
| DG-31 | Task dialog: score breakdown (Priority, Due date, Reminders, Age with weights) + `Status weight: ×n/10` when < 10 | UI/Dialogs.ps1:693-699 | renderer/ui/taskdialog.js (391-398) | done | not verified (no text assertion; screenshot review) |
| DG-32 | Task dialog: closed task shows `—` and `Closed task: excluded from the priority ranking.` | UI/Dialogs.ps1:687-690 | renderer/ui/taskdialog.js (391) | done | not verified (no text assertion) |
| DG-33 | Task dialog: reminder count, last reminder, Remind / Undo buttons (Remind disabled when closed, Undo when 0) | UI/Dialogs.ps1:701-705, 507-518 | renderer/ui/taskdialog.js | done | not verified (no UI test; model: port-1-core.test.js › Reminders: undo last reminder) |
| DG-34 | Task dialog: meta line `Created … · Last modified … · Completed …` | UI/Dialogs.ps1:706-709 | renderer/ui/taskdialog.js | done | not verified (no text assertion) |
| DG-35 | Task dialog: history list (text + date HH:mm) | UI/Dialogs.ps1:710-713 | renderer/ui/taskdialog.js (408-409) | done | screenshot review |
| DG-36 | Task dialog: Delete button with confirmation | UI/Dialogs.ps1:519-524 | renderer/ui/taskdialog.js | done | not verified (no UI test) |
| DG-37 | Task dialog: field-level invalid marking (code, title, owner, project, client, description, link, status, priority, due date) | UI/Dialogs.ps1:633, 664-678 | renderer/ui/taskdialog.js `save`; common.js `setInvalid` (40) | done | not verified (no UI test; messages covered by differential.test.js › differential: task input validation messages in en (120 cases)) |
| DG-38 | Task dialog: invalid due date message (`due date is not a valid date. Expected format …`) | UI/Dialogs.ps1:640 | renderer/ui/taskdialog.js `save` (localized key) | different-justified | not verified (PS text was hardcoded Italian; now a localized key (DECISIONS E)) |
| DG-39 | Task dialog title `Nuovo task` (hardcoded Italian in PS) | UI/Dialogs.ps1:327 | renderer/ui/taskdialog.js (localized key `New task`) | different-justified | i18n.test.js › every t('...') text used in the renderer code has an Italian translation |
| DG-40 | To-do picker dialog | UI/Dialogs.ps1:220-286; TodoPickerDialog.xaml | renderer/ui/taskdialog.js `showTodoPicker` (472) | done | lib/selftest.js › dialog openPicker opens |
| DG-41 | About dialog: logo (white on dark theme), `Version {0}`, data path, copyright `© {0} Manuel Tonello` | UI/Dialogs.ps1:718-727; AboutDialog.xaml | renderer/ui/common.js `showAbout` (209) | done | lib/selftest.js › dialog openAbout opens |
| DG-42 | About dialog: website, donate, open data folder, change data folder, close | UI/Dialogs.ps1:728-736 | renderer/ui/common.js `showAbout` (209-230) | done | not verified (opens external targets) |
| DG-43 | Open data folder in the file manager | UI/Dialogs.ps1:731; Ui.ps1:1295 | main.js `system:openDataFolder` (233, `shell.openPath`) | different-justified | not verified (opens the OS file manager) |
| DG-44 | Open publisher website (`https://www.txnello.com/`) | UI/Dialogs.ps1:12-14 | renderer/ui/common.js (230); main.js `system:openExternal` | done | not verified (opens an external browser) |
| DG-45 | Welcome / user name prompt (closing it exits the app) | UI/Ui.ps1:1562-1571 | renderer/main.js `promptUserName` (35-44) | done | lib/selftest.js › welcome dialog on first run; lib/selftest.js › welcome dialog closed after saving the name |
| DG-46 | Prompt repeated after a folder switch / restore when the name is missing | UI/Ui.ps1:782 | renderer/main.js `promptUserNameAgain` (114) | done | not verified (no UI test) |
| DG-47 | `Data warning` dialog for startup warnings | UI/Ui.ps1:1614-1616 | renderer/main.js `showWarnings` (47) | done | not verified (no test) |
| DG-48 | Unhandled UI action error dialog `Operation failed` | UI/Theme.ps1:200-206 | renderer/ui/common.js `showUiError` (58), `guarded` (65) | done | lib/selftest.js › no UI errors (selftest collects UI errors) |
| DG-49 | Unhandled exception dialog `Unexpected error` + log | UI/Ui.ps1:1600-1605 | renderer/main.js (102-103) logs and calls `showUiError` (title `Operation failed`) | partial | not verified (title differs; key `Unexpected error` exists in the locales but is unused) |
| DG-50 | Dialogs open with no overflow in every viewport | n/a | lib/selftest.js `checkLayout` | done | lib/selftest.js › layout dialog openNewTask |

## Settings page

Cards of the Settings view.

| ID | Feature | Source | Electron equivalent | Status | Verified by |
|----|---------|--------|---------------------|--------|-------------|
| ST-01 | Statuses card: list with color dot, `open · n/10` or `closed`, Add / Edit / Delete / Up / Down | UI/Ui.ps1:802-804, 1058-1085 | renderer/ui/settings.js `buildSettingsView` (65), `listCard` (51) | done | lib/selftest.js › layout view settings |
| ST-02 | Status delete confirmation text (`{0} tasks use this status…` / `No task uses this status.`) and toast with moved count | UI/Ui.ps1:1073-1083 | renderer/ui/settings.js (status card) | done | not verified (no UI test) |
| ST-03 | Priority levels card: list sorted by value, `value {0}`, Add / Edit / Delete (no reorder) | UI/Ui.ps1:805-807, 1088-1112 | renderer/ui/settings.js (priority card) | done | not verified (no UI test) |
| ST-04 | Priority add default value = max + 1, color `#F97316` | UI/Ui.ps1:1089-1090 | renderer/ui/settings.js | done | not verified (no UI test) |
| ST-05 | Owners card: Add / Edit / Delete / Up / Down (+ confirmation, toasts) | UI/Ui.ps1:808-810, 1115-1140 | renderer/ui/settings.js `listCard` | done | not verified (no UI test) |
| ST-06 | Projects card | UI/Ui.ps1:811-813, 1171-1196 | renderer/ui/settings.js `listCard` | done | not verified (no UI test) |
| ST-07 | Clients card | UI/Ui.ps1:814-816, 1143-1168 | renderer/ui/settings.js `listCard` | done | not verified (no UI test) |
| ST-08 | `First select {0} from the list` error toast when nothing selected | UI/Ui.ps1:883-888 | renderer/ui/settings.js `needSelection` (45) | done | not verified (no UI test) |
| ST-09 | List selection kept across reload | UI/Ui.ps1:797-816 | renderer/ui/settings.js `fillList` (32) | done | not verified (no UI test) |
| ST-10 | Weight sliders (4) with `%` labels and `Total: {0}%` | UI/Ui.ps1:818-823, 848-854 | renderer/ui/settings.js (187-206) | done | screenshot review |
| ST-11 | Moving a slider redistributes the others proportionally (sum 100) | UI/Ui.ps1:856-881 | renderer/core/queries.js `redistributeWeights` (247) | done | not verified (no test for the redistribution) |
| ST-12 | Weights applied after 450 ms pause + toast `Weights updated: ranking recalculated` | UI/Ui.ps1:1199-1215 | renderer/ui/settings.js (202-206) | done | not verified (no test of the timer) |
| ST-13 | Scoring parameters: due-date score when missing 0..100, age cap 1..3650, urgent threshold 1..100 (comma accepted) | UI/Ui.ps1:919-939, 1216-1227 | renderer/ui/settings.js (parameter validation) | done | not verified (no UI test) |
| ST-14 | Parameter error text `{0}: enter a number between {1} and {2}.` and red fields cleared while typing | UI/Ui.ps1:935, 941-951, 1018-1043 | renderer/ui/settings.js | done | not verified (no UI test) |
| ST-15 | `Parameters applied` toast | UI/Ui.ps1:1226 | renderer/ui/settings.js | done | not verified (no UI test) |
| ST-16 | Restore default parameters (confirmation `Restore default parameters?` + toast) | UI/Ui.ps1:1228-1232 | renderer/ui/settings.js | done | not verified (no UI test) |
| ST-17 | Preferences card: language, theme, date format (with today shown in each format), code prefix, user name, backups to keep | UI/Ui.ps1:833-843 | renderer/ui/settings.js (preferences card) | done | screenshot review |
| ST-18 | Preference validation (backups 5..500, prefix 1-10 alphanumeric, name 1..80, language/theme/date format) | UI/Ui.ps1:953-994 | renderer/ui/settings.js (validation) | done | not verified (no UI test; backend covered by port-4-product.test.js › Language: switching to Italian: texts, default names, culture and persistence) |
| ST-19 | Preference error text and invalid-field clearing | UI/Ui.ps1:996-1006, 1018-1055 | renderer/ui/settings.js | done | not verified (no UI test) |
| ST-20 | Save preferences (language switch rebuilds the window and keeps the view; theme applied; toast `Preferences saved`) | UI/Ui.ps1:901-917, 1235-1252 | renderer/ui/settings.js (322); renderer/main.js `rebuild` | done | lib/selftest.js › language it rebuilds the window |
| ST-21 | Window rebuilt on language change keeps position and size | UI/Ui.ps1:903-914 | n/a: the renderer re-renders in place (window untouched) | different-justified | lib/selftest.js › language en rebuilds the window |
| ST-22 | Startup checkboxes saved immediately (toast `Startup and background preferences saved`) | UI/Ui.ps1:785-793, 1013-1016 | renderer/ui/settings.js (295-305) | done | not verified (no UI test; persistence: port-4-product.test.js › Language: startup and background preferences persist and default safely) |
| ST-23 | Startup texts per platform (Windows wording vs generic) | MainWindow.xaml (startup card) | renderer/ui/settings.js (329-331) | done | not verified (no test) |
| ST-24 | Website button in Settings | UI/Ui.ps1:1011 | renderer/ui/settings.js (325) | done | not verified (opens an external browser) |
| ST-25 | Data folder text `Data folder: {0} · tasks.json · settings.json · history.json` | UI/Ui.ps1:844 | renderer/ui/settings.js `loadSettingsView` (388) | done | not verified (no text assertion) |
| ST-26 | Cloud-sync warning text under the data folder card | MainWindow.xaml:634 | renderer/ui/settings.js (locale key present in en.json/it.json) | done | i18n.test.js › EN and IT tables have exactly the same keys, and no Italian text is empty |
| ST-27 | Light theme button also refreshes the Settings page | UI/Ui.ps1:1253-1258 | renderer/ui/shell.js `toggleTheme` (167) | done | lib/selftest.js › theme light |

## Backups / import / export / data-folder switch

Backup list, restore, export, import, folder change.

| ID | Feature | Source | Electron equivalent | Status | Verified by |
|----|---------|--------|---------------------|--------|-------------|
| BK-01 | Backup list: date `dd/MM/yyyy HH:mm:ss`, reason label, size KB | UI/Ui.ps1:723-728 | renderer/ui/settings.js `loadBackupList` (380) | done | not verified (no UI test; data: storage.test.js › zip round trip and snapshot listing / restore) |
| BK-02 | Reason labels (auto, manual, pre-delete, pre-upgrade, pre-import, pre-deletestatus, pre-deletepriority; unknown shows the raw reason) | UI/Ui.ps1:714-721 | renderer/core/app.js `getBackupReasonLabel` (885) | done | not verified (no test (same quirk kept: `pre-delete-status` is not labelled in either app)) |
| BK-03 | Create backup now (manual snapshot, prune, toast `Backup created`) | UI/Ui.ps1:1261-1265 | renderer/ui/settings.js (backup buttons); app.js `newSnapshot` (798) | done | not verified (no UI test) |
| BK-04 | Restore selected backup (confirmation, safety snapshot, reload, toast) | UI/Ui.ps1:1266-1273 | renderer/ui/settings.js; app.js `restoreBackup` (838) | done | port-3-lists.test.js › Backup: full backup export and import (restore) |
| BK-05 | `Select a backup from the list` error toast | UI/Ui.ps1:1268 | renderer/ui/settings.js | done | not verified (no UI test) |
| BK-06 | Export full backup (`.zip`, name `Nexora-backup-yyyyMMdd-HHmm.zip`, overwrites chosen file) | UI/Ui.ps1:1274-1284 | main.js `system:exportBackup` (249); renderer/ui/settings.js | done | port-3-lists.test.js › Backup: full backup export and import (restore) (model); not verified (native save dialog not automatable) |
| BK-07 | Import full backup (`.zip` picker, confirmation, pre-import snapshot, reload, toast) | UI/Ui.ps1:1285-1294 | main.js `system:importBackup` (259); renderer/ui/settings.js | done | port-3-lists.test.js › Backup: invalid archive import is rejected without touching data (model); not verified (native open dialog not automatable) |
| BK-08 | Open data folder button | UI/Ui.ps1:1295 | main.js `system:openDataFolder` (233) | different-justified | not verified (opens the OS file manager) |
| BK-09 | Change data folder: picker, same folder = no-op | UI/Ui.ps1:746-762 | renderer/ui/settings.js `chooseDataFolder` (413) | done | not verified (native dialog not automatable) |
| BK-10 | Change data folder: folder with data asks Overwrite / Keep / Merge / Cancel | UI/Ui.ps1:763-766 | renderer/ui/settings.js `chooseDataFolder`; common.js `showDataFolderChoice` | done | lib/selftest.js › dialog openFolderChoice opens |
| BK-11 | Change data folder: empty folder uses checkbox "Copy current data…" (Overwrite) or Keep | UI/Ui.ps1:767-769 | renderer/ui/settings.js `chooseDataFolder` | done | not verified (no UI test) |
| BK-12 | Change data folder: reload language/theme, show warnings, toast, name prompt | UI/Ui.ps1:771-782 | renderer/ui/settings.js `chooseDataFolder`; renderer/main.js `afterReload` | done | not verified (no UI test; model: port-4-product.test.js › Product: data folder switch protects existing data, copies current data, and persists the choice) |
| BK-13 | Folder picker: choosing a file reports `Choose a folder, not a file.` | UI/Ui.ps1:738 | n/a: Electron uses a real folder picker (`openDirectory`) | different-justified | not verified (PS workaround for an OpenFileDialog; message unused in Electron) |
| BK-14 | Folder picker placeholder `Select this folder` | UI/Ui.ps1:748, 739-742 | n/a: Electron uses a real folder picker | different-justified | not verified (PS workaround for an OpenFileDialog) |

## Shell (tray, autostart, single instance, splash, timers)

Windows-specific features and their Electron replacements. Installers were only config-validated with `electron-builder --win --dir`; macOS/Linux are unverified.

| ID | Feature | Source | Electron equivalent | Status | Verified by |
|----|---------|--------|---------------------|--------|-------------|
| SH-01 | Tray icon with menu `Open NEXORA` / `Exit NEXORA`, double-click opens | UI/Ui.ps1:1338-1376 | main.js `applyTray` (147-163) | different-justified | not verified (tray not automatable; Windows only checked manually if at all) |
| SH-02 | Tray exists only when `hideOnClose` is on; created/removed on preference change | UI/Ui.ps1:1340-1350, 1543 | main.js `applyTray` (147), `system:applyPreferences` | different-justified | not verified (tray not automatable) |
| SH-03 | Tray labels follow the UI language | UI/Ui.ps1:1373-1374 | renderer/main.js (19) `trayLabels` | done | not verified (tray not automatable) |
| SH-04 | Close button hides the window to the tray when `hideOnClose` (unless exit requested / window being replaced) | UI/Ui.ps1:1421-1427 | main.js `win.on('close')` (98-100) | done | not verified (window close not automated) |
| SH-05 | Exit from the tray menu quits | UI/Ui.ps1:1333-1336 | main.js `quitApp` (165) | done | not verified (tray not automatable) |
| SH-06 | Session end (logoff/shutdown) bypasses hide-on-close | UI/Ui.ps1:1606-1609 | main.js `before-quit` sets `state.quitting` (339) | done | not verified (needs an OS session end) |
| SH-07 | Open at login (Run key / MSIX StartupTask) | Modules/AppInfo.ps1:105-157 | main.js `applyLoginItem` (169-175, `setLoginItemSettings`) | different-justified | not verified (packaged build only; real login item not exercised) |
| SH-08 | Autostart applies in packaged builds only; never in dev/test; not on Linux | Modules/AppInfo.ps1:107, 131 (`TestMode`) | main.js `applyLoginItem` (170-172) | different-justified | not verified (by design not run in tests) |
| SH-09 | Autostart re-registered at every launch when enabled (`Ensure-StartupRegistration`) | UI/Ui.ps1:1586-1590 | renderer/main.js (93) `applyPreferences` at boot | done | not verified (login item not exercised) |
| SH-10 | Autostart disabled at launch when the preference is off | UI/Ui.ps1:1588-1589 | renderer/main.js (93) | done | not verified (login item not exercised) |
| SH-11 | Failure to register autostart becomes a startup warning (`Automatic startup could not be configured: {0}`) | UI/Ui.ps1:1591-1594 | none: `applyLoginItem` returns `{applied:false}` but the renderer never turns it into a warning | todo | not verified (string present in locales, never raised) |
| SH-12 | `Windows did not enable NEXORA at startup…` error (packaged StartupTask state) | Modules/AppInfo.ps1:97-99, 115-118 | none: `setLoginItemSettings` returns no state | todo | not verified (not implementable as a check; string unused) |
| SH-13 | Packaged (MSIX) startup task API (`Test-PackagedApp`, WinRT) | Modules/AppInfo.ps1:46-103 | n/a (no MSIX package) | different-justified | not verified (not applicable) |
| SH-14 | `StartupApproved` registry cleanup when disabling | Modules/AppInfo.ps1:136-157 | handled by Windows through `setLoginItemSettings` | different-justified | not verified (not applicable) |
| SH-15 | Autostart command quoting / launcher path | Modules/AppInfo.ps1:23-37 | handled by Electron (`process.execPath`) | different-justified | not verified (not applicable) |
| SH-16 | Autostart start-hidden flag | n/a (PS shows the window at login) | main.js (173 `--hidden` argument; 305-307 only skips the splash, the window still shows in `ready-to-show` 102-105) | partial | not verified (the `--hidden` flag is passed but the window is still shown; same visible result as PS) |
| SH-17 | Single instance: second launch activates the first window | Modules/AppInfo.ps1:235-268; UI/Ui.ps1:1303-1331 | main.js `requestSingleInstanceLock` + `second-instance` -> `showMainWindow` (335-338, 128-132) | different-justified | not verified (needs two processes) |
| SH-18 | Second instance on the same data folder refused (lock file) | Modules/AppInfo.ps1:243-249 | lib/storage.js `acquireFolderLock` (37); main.js (296-297) | different-justified | port-4-product.test.js › Product: a second instance does not open the same data folder (lock file) and a stale lock is taken over |
| SH-19 | Show window from tray/activation (show, restore from minimized, focus) | UI/Ui.ps1:1303-1308 | main.js `showMainWindow` (128) | done | not verified (needs a second process) |
| SH-20 | Splash while loading, closed when the main window is ready (content rendered) | UI/Ui.ps1:1573-1577, 1611 | main.js `showSplash` (133), `closeSplash` (141); renderer/splash.html | different-justified | not verified (splash not captured by the selftest (skipped in test mode)) |
| SH-21 | Splash skipped when started with `--hidden` | n/a | main.js (305) | done | not verified (not exercised) |
| SH-22 | Clock timer every 30 s -> day rollover (`Test-DayRollover`) | UI/Ui.ps1:1416-1419 | renderer/ui/shell.js `startClock` (501, 30000 ms) | done | not verified (no test of the timer) |
| SH-23 | Rollover also on window activation | UI/Ui.ps1:1420 | main.js `focus` event (101) -> renderer/main.js (99) | done | not verified (no test) |
| SH-24 | Rollover on resume from sleep and when the tab becomes visible (Electron-only addition) | n/a (PS: only 30 s tick and Activated) | main.js `powerMonitor resume` (309); renderer/main.js (99-101) | done | not verified (no test) |
| SH-25 | Rollover refreshes the visible view (Today or table) | UI/Ui.ps1:1380-1391 | renderer/ui/shell.js `dayRollover` (495) | done | not verified (no UI test) |
| SH-26 | Toast timer 3.4 s | UI/Ui.ps1:1412-1414 | renderer/ui/shell.js (48, 3400 ms) | done | not verified (no test) |
| SH-27 | Weights debounce 450 ms | UI/Ui.ps1:1199-1206 | renderer/ui/settings.js (206) | done | not verified (no test) |
| SH-28 | Activation-event polling timer 300 ms | UI/Ui.ps1:1316-1331 | n/a: replaced by the `second-instance` event (no polling) | different-justified | not verified (not applicable) |
| SH-29 | Dark title bar (DWM `DwmSetWindowAttribute` 20) | UI/Theme.ps1:68-76 | main.js `nativeTheme.themeSource` (270); window background color per theme (85) | different-justified | screenshot review |
| SH-30 | Window icon and taskbar AppUserModelID | UI/Theme.ps1:213-220; AppInfo.ps1:9 | main.js `setAppUserModelId` (25), `icon` (85) | done | not verified (not asserted) |
| SH-31 | Window opens maximized (restored size 1700x820, min 780x540) | UI/MainWindow.xaml:3 | main.js (84, 104) | done | not verified (window size not asserted) |
| SH-32 | Startup order: storage, state, startup registration, language, version check, daily snapshot, theme, window, warnings, name prompt | UI/Ui.ps1:1579-1621 | renderer/main.js (boot sequence 60-110); main.js (296-310) | done | lib/selftest.js › renderer booted |
| SH-33 | Splash/app start only when the data folder lock is acquired | Modules/AppInfo.ps1:243-249 | main.js (296-297) error box when locked | different-justified | not verified (needs two processes) |
| SH-34 | Hardcoded English fallback `NEXORA could not start:` when locales fail to load | n/a (PS has no such file) | renderer/main.js (120); DECISIONS E | done | not verified (no test) |
| SH-35 | External URL allow-list (http/https only), navigation and popups denied, CSP, sandbox, context isolation | n/a (WPF has no web surface) | main.js (94-97, 231), preload.cjs | done | not verified (no test; security review by reading code only) |
| SH-36 | Windows installer (NSIS), no code signing / auto-update | Build/Installer/* | package.json `build.nsis` | different-justified | not verified (only `electron-builder --win --dir` was validated; installer exe not run) |
| SH-37 | macOS (`dmg`, `zip`) and Linux (`AppImage`, `deb`) packages | n/a (Windows-only app) | package.json `build.mac`, `build.linux` | different-justified | not verified (macOS/Linux unverified) |

## Localization

PS `Strings.ps1` (503 lines, one English->Italian pair per line) vs `renderer/locales/{en,it}.json` (510 keys each).

| ID | Feature | Source | Electron equivalent | Status | Verified by |
|----|---------|--------|---------------------|--------|-------------|
| LZ-01 | String table: every key of `Strings.ps1` exists in `en.json` and `it.json` | Modules/Strings.ps1:4-503 | renderer/locales/en.json, it.json | done | i18n.test.js › EN and IT tables have exactly the same keys, and no Italian text is empty |
| LZ-02 | Placeholders `{0}`, `{1}` identical in both languages | Modules/Strings.ps1:4-503 | renderer/locales/*.json | done | i18n.test.js › placeholders are the same in both languages |
| LZ-03 | Group: menu / navigation / tooltips (Dashboard, Today's to-dos, All tasks, My tasks, By owner/client/project, Completed, Settings, Light/Dark theme) | Modules/Strings.ps1:182, 441 (and MainWindow.xaml text) | renderer/locales/*.json; renderer/ui/shell.js `t(...)` | done | i18n.test.js › every t('...') text used in the renderer code has an Italian translation |
| LZ-04 | Group: dashboard (stat cards, filters, search, action buttons, empty states, subtitles) | Modules/Strings.ps1:11-20, 230-239 | renderer/locales/*.json | done | i18n.test.js › every t('...') text used in the renderer code has an Italian translation |
| LZ-05 | Group: task dialog (fields, hints, calendar buttons, side panel, history, to-dos) | Modules/Strings.ps1:125, 175, 198, 372, 488 | renderer/locales/*.json | done | i18n.test.js › every t('...') text used in the renderer code has an Italian translation |
| LZ-06 | Group: settings (cards, descriptions, sliders, parameters, preferences, startup) | Modules/Strings.ps1:8, 21-30, 312, 444, 450 | renderer/locales/*.json | done | i18n.test.js › every t('...') text used in the renderer code has an Italian translation |
| LZ-07 | Group: backups and data folder (labels, dialogs, folder choice) | Modules/Strings.ps1:37-61, 384-394, 500-503 | renderer/locales/*.json | done | i18n.test.js › every t('...') text used in the renderer code has an Italian translation |
| LZ-08 | Group: messages / toasts (created, deleted, moved, applied, restored, exported...) | Modules/Strings.ps1:312, 376, 413, 450 | renderer/locales/*.json | done | i18n.test.js › every t('...') text used in the renderer code has an Italian translation |
| LZ-09 | Group: errors / validation (`The name is required.`, limits, `Select a valid status.`, archive errors) | Modules/Strings.ps1:153, 169, 430 | renderer/locales/*.json | done | differential.test.js › differential: task input validation messages in it (120 cases) |
| LZ-10 | Group: about (`Version {0}`, copyright, developer line) | Modules/Strings.ps1:500-503 | renderer/locales/*.json | done | lib/selftest.js › dialog openAbout opens |
| LZ-11 | Group: tray (`Open NEXORA`, `Exit NEXORA`) | Modules/Strings.ps1:31-32 | renderer/locales/*.json; main.js `trayLabels` | done | not verified (tray not automatable) |
| LZ-12 | Group: Today / to-dos (archive texts, picker texts) | Modules/Strings.ps1:339, 362, 441 | renderer/locales/*.json | done | i18n.test.js › every t('...') text used in the renderer code has an Italian translation |
| LZ-13 | Hardcoded Italian strings in PS code (`Nuovo task`, `es.`, due-date error) turned into keys (11 strings) | UI/Dialogs.ps1:327, 354, 640 | renderer/locales/*.json; tools/ui-extra-strings.json | different-justified | i18n.test.js › every t('...') text used in the renderer code has an Italian translation |
| LZ-14 | No hardcoded visible text in HTML / UI modules | Tests/Run-Tests.ps1:1274-1284 (XAML scan) | tests/i18n.test.js | done | i18n.test.js › no visible text is hardcoded in index.html (everything goes through data-i18n / t()) |
| LZ-15 | XAML text is translated at load (`Import-Xaml` regex) | UI/Theme.ps1:78-95 | renderer/index.html `data-i18n` + `renderer/core/i18n.js` | different-justified | i18n.test.js › no visible text is hardcoded in index.html (everything goes through data-i18n / t()) |
| LZ-16 | Default status/priority names follow the language until customized | Modules/Config.ps1:3-21 | renderer/core/config.js `DEFAULT_NAMES` (9) | done | port-4-product.test.js › Language: switching to Italian: texts, default names, culture and persistence |
| LZ-17 | English default; Italian selectable; culture `en-US` / `it-IT` for dates and sorting | Modules/Utils.ps1:86-92 | renderer/core/i18n.js (`getLocale` 35, collators 140-145) | done | differential.test.js › differential: date formatting in it (5 formats x 64 dates) |
| LZ-18 | Culture-aware sorting of owners/projects/clients | Modules/Tasks.ps1:228, 237, 246 | renderer/core/i18n.js `nameCollator`, `sortCollator` | done | differential.test.js › differential: owner / project / client lists sorted in it (culture-aware, case-insensitive) |
| LZ-19 | Month names / date patterns per language | Modules/Config.ps1:206-225 | renderer/core/i18n.js `MONTHS` (9); utils.js `formatDatePattern` (199) | done | differential.test.js › differential: date parsing in it |
| LZ-20 | Number formatting (`0.0` scores) per culture | UI/Ui.ps1:127 | renderer/core/i18n.js `formatNumber`, `formatFixed` (57-63) | done | not verified (no test) |
| LZ-21 | Language change rebuilds all UI text | UI/Ui.ps1:901-917 | renderer/main.js `rebuild` | done | lib/selftest.js › language it rebuilds the window |
| LZ-22 | Italian weekday names in the calendar | WPF Calendar (culture) | renderer/ui/taskdialog.js `openCalendar` (`Intl`) | different-justified | not verified (no UI test) |

## Responsive (Electron-only additions, marked "added for responsive, no PS counterpart")

The WPF window has only a minimum width (780) and a compact sidebar; everything below is new.

| ID | Feature | Source | Electron equivalent | Status | Verified by |
|----|---------|--------|---------------------|--------|-------------|
| RS-01 | Phone layout below 768 px: sidebar becomes a drawer with scrim, menu button, Esc/scrim/resize close it — added for responsive, no PS counterpart | n/a | renderer/styles/app.css:301-309; renderer/ui/shell.js `openDrawer`/`closeDrawer` (175-176) | done | lib/selftest.js › layout view dashboard (390x844 and 360x640 in the screenshot matrix); screenshot review |
| RS-02 | Table turns into cards below 768 px (same DOM) — added for responsive, no PS counterpart | n/a | renderer/styles/app.css (max-width: 768px block) | done | screenshot review |
| RS-03 | Visible "More actions" button on rows for touch and <= 768 px — added for responsive, no PS counterpart | n/a | renderer/ui/shell.js `buildRow` (312, `row-more`) | done | not verified (touch not automated) |
| RS-04 | Reorder by up/down buttons (touch) and Alt+Arrow on the grip — added for responsive, no PS counterpart | n/a | renderer/ui/taskdialog.js `makeReorderable` (99-128), `reorderButtons` (130) | done | not verified (no UI key test) |
| RS-05 | Pagination (150 rows, "Show more ({0} remaining)" adds 300) — added for responsive, no PS counterpart (PS: row virtualization) | n/a | renderer/ui/shell.js `drawRows` (286), `PAGE` | done | lib/selftest.js › long list is paginated |
| RS-06 | Whole bulk cell as checkbox hit area (bigger touch target) — added for responsive, no PS counterpart | n/a | renderer/ui/shell.js (334-335) | done | not verified (no UI click test) |
| RS-07 | Phone layout selected by viewport width only, not pointer type — added for responsive, no PS counterpart | n/a | renderer/styles/app.css:61, 301 | done | screenshot review |
| RS-08 | Viewport matrix 360x640, 390x844, 768x1024, 1024x768, 1280x800, 1920x1080 x themes x languages — added for responsive, no PS counterpart | n/a | lib/selftest.js `VIEWPORTS` (10), `OVERFLOW_PROBE` | done | lib/selftest.js › layout 1280x800 dashboard dark en (run with `NEXORA_SHOTS=full`) |
| RS-09 | No horizontal overflow on any view or dialog (probe) — added for responsive, no PS counterpart | n/a | lib/selftest.js `checkLayout` | done | lib/selftest.js › layout view settings; lib/selftest.js › layout dialog openNewTask |
| RS-10 | Reduced-motion support for the donate sheen — added for responsive, no PS counterpart | n/a | renderer/styles/app.css:272 | done | screenshot review |
| RS-11 | Landscape phone tweaks (scrollable drawer, compact header) — added for responsive, no PS counterpart | n/a | renderer/styles/app.css:396 | done | screenshot review |
| RS-12 | Dynamic viewport height (`100dvh`) — added for responsive, no PS counterpart | n/a | renderer/styles/app.css:113 | done | screenshot review |
| RS-13 | Accessible names, roles and `aria-live` toast — added for responsive, no PS counterpart | n/a | renderer/ui/shell.js (`aria-label`, `role=status`) | done | not verified (no accessibility audit tool run) |
| RS-14 | Browser preview (separate localStorage data, JSON export) — not a product, added for responsive, no PS counterpart | n/a | renderer/preview-api.js; scripts/preview-server.mjs | done | not verified (manual only) |
| RS-15 | Test hooks `window.__nx` for the selftest — Electron-only, no PS counterpart | n/a | renderer/test-hooks.js | done | lib/selftest.js › renderer booted |

## Tests (each `Run-Tests.ps1` section mapped to its port or to a DECISIONS reason)

Sections are the `Write-Host` headings of `Tests/Run-Tests.ps1`. Electron tests are run with `npm test` (`node --test`) in `nexora-Electron/`.

| ID | Feature | Source | Electron equivalent | Status | Verified by |
|----|---------|--------|---------------------|--------|-------------|
| TS-01 | First launch and persistence (1 test) | Tests/Run-Tests.ps1:30-44 | tests/port-1-core.test.js | done | port-1-core.test.js › First launch and persistence: first launch without files creates settings/tasks/history with defaults |
| TS-02 | Creation / editing / deletion (9 tests: create, validation, automatic code, edit, duplicate, multi-duplicate, link, delete, multi-delete, round trip) | Tests/Run-Tests.ps1:45-137 | tests/port-1-core.test.js "Creation:" and "Deletion:" tests (10 ported) | done | port-1-core.test.js › Creation: create a valid task ... port-1-core.test.js › Deletion: JSON save and reload (round-trip) |
| TS-03 | Prioritization engine (9 tests) | Tests/Run-Tests.ps1:138-200 | tests/port-1-core.test.js "Engine:" tests + tests/differential.test.js (400-case oracle) | done | port-1-core.test.js › Engine: formula: score = weighted sum of factors; differential.test.js › differential: score breakdown, closed / urgent / overdue (400 cases) |
| TS-04 | Reminders (2 tests) | Tests/Run-Tests.ps1:201-216 | tests/port-1-core.test.js "Reminders:" | done | port-1-core.test.js › Reminders: register reminder: counter, date, score, history |
| TS-05 | Custom statuses (5 tests) | Tests/Run-Tests.ps1:217-272 | tests/port-1-core.test.js "Statuses:" | done | port-1-core.test.js › Statuses: cannot delete/close the last open status |
| TS-06 | Priority levels (1 test) | Tests/Run-Tests.ps1:273-282 | tests/port-1-core.test.js "Priority levels:" | done | port-1-core.test.js › Priority levels: create, edit, delete level (with reassignment) |
| TS-07 | Status score weight (4 tests) | Tests/Run-Tests.ps1:283-344 | tests/port-1-core.test.js "Status weight:" | done | port-1-core.test.js › Status weight: settings files: statuses without a weight load as 10 and invalid weights are repaired |
| TS-08 | First-run name (2 tests) | Tests/Run-Tests.ps1:345-372 | tests/port-2-todos.test.js "First-run name:" | done | port-2-todos.test.js › First-run name: settings of older versions without a name are asked for it; settings with a name are not |
| TS-09 | Complete action (3 tests) | Tests/Run-Tests.ps1:373-415 | tests/port-2-todos.test.js "Complete action:" | done | port-2-todos.test.js › Complete action: on an already completed task changes nothing |
| TS-10 | Bulk Complete and Reminder (2 tests) | Tests/Run-Tests.ps1:416-440 | tests/port-2-todos.test.js "Bulk Complete and Reminder:" | done | port-2-todos.test.js › Bulk Complete and Reminder: bulk Complete closes every open task and skips the closed ones |
| TS-11 | To-do list (5 tests) | Tests/Run-Tests.ps1:441-505 | tests/port-2-todos.test.js "To-do list:" | done | port-2-todos.test.js › To-do list: to-dos survive a save and reload, and old files without them load cleanly |
| TS-12 | Today's to-dos (9 tests) | Tests/Run-Tests.ps1:506-703 | tests/port-2-todos.test.js "Today:" | done | port-2-todos.test.js › Today: renaming a to-do from Today: standalone changes its text, a linked one renames the task's to-do (and the task's rename shows in Today) |
| TS-13 | Custom owners (3 tests) | Tests/Run-Tests.ps1:704-736 | tests/port-3-lists.test.js "Owners:" | done | port-3-lists.test.js › Owners: owners of existing tasks are imported into settings |
| TS-14 | Projects (4 tests) | Tests/Run-Tests.ps1:737-796 | tests/port-3-lists.test.js "Projects:" | done | port-3-lists.test.js › Projects: projects used by tasks but missing from settings are imported on load |
| TS-15 | Clients (5 tests incl. compatibility files) | Tests/Run-Tests.ps1:797-903 | tests/port-3-lists.test.js "Clients:" and "Compatibility:" | done | port-3-lists.test.js › Compatibility: files written by 1.0.4 (no project / projects keys) load as "no project" and stay intact |
| TS-16 | Backup, restore, robustness (7 tests) | Tests/Run-Tests.ps1:904-959 | tests/port-3-lists.test.js "Backup:" + tests/storage.test.js | done | port-3-lists.test.js › Backup: snapshot cleanup: keeps the last N, never manual ones; storage.test.js › corrupt file: restored from .bak with a warning and the corrupt copy is kept |
| TS-17 | Date format (2 tests) | Tests/Run-Tests.ps1:960-974 | tests/port-3-lists.test.js "Date format:" + tests/differential.test.js date tests | done | port-3-lists.test.js › Date format: relative due-date hint; differential.test.js › differential: due-date hint in en |
| TS-18 | Product: version, data location, migration (9 tests: version, profile folder, registry pointer, legacy pointer, second instance, legacy copy, legacy load, folder switch, branding) | Tests/Run-Tests.ps1:975-1195 | tests/port-4-product.test.js "Product:" (9 ported + folder-in-use test) | done | port-4-product.test.js › Product: data folder switch protects existing data, copies current data, and persists the choice; port-4-product.test.js › Product: a folder in use by another instance cannot be selected |
| TS-19 | Product: "a second instance requests activation instead of showing an already-running error" (activation event) | Tests/Run-Tests.ps1:1039-1050 | tests/port-4-product.test.js replaced by the lock-file test | different-justified | port-4-product.test.js › Product: a second instance does not open the same data folder (lock file) and a stale lock is taken over (DECISIONS F: no named event in Electron) |
| TS-20 | Language (English default, Italian selectable) (5 tests) | Tests/Run-Tests.ps1:1196-1273 | tests/port-4-product.test.js "Language:" | done | port-4-product.test.js › Language: legacy settings without language migrate to English default names |
| TS-21 | Every visible text in the XAML files has an Italian translation | Tests/Run-Tests.ps1:1274-1284 | tests/i18n.test.js (no hardcoded text in `index.html`; DECISIONS F: no XAML) | different-justified | i18n.test.js › no visible text is hardcoded in index.html (everything goes through data-i18n / t()) |
| TS-22 | Every `T '...'` text used in the PowerShell code has an Italian translation | Tests/Run-Tests.ps1:1285-1296 | tests/i18n.test.js `t('...')` scan | done | i18n.test.js › every t('...') text used in the renderer code has an Italian translation |
| TS-23 | Throw-away registry key for the data pointer | Tests/Run-Tests.ps1:9-14 | tests/port-4-product.test.js `testPointer` (24); main.js `cleanupTest` (`NexoraSelftest-<pid>`); DECISIONS F | done | port-4-product.test.js › Product: the chosen data folder is kept outside the data folders: nothing is written to the default folder and deleting it changes nothing |
| TS-24 | Differential tests against the PowerShell oracle (Electron-only, 1000+ cases) | n/a (oracle = `tests/tools/run-ps-oracle.ps1` running the PS modules) | tests/differential.test.js, tests/fixtures/diff-expected.json | done | differential.test.js › differential: settings repair / migration (124 cases) |
| TS-25 | End-to-end selftest: boot, welcome dialog, 9 views, dialogs, Yes/No order, themes, languages, 2000 tasks, valid JSON, daily backup | n/a (WPF has no UI test) | lib/selftest.js (run with `electron . --selftest`) | done | lib/selftest.js › renderer booted |
| TS-26 | UI behaviour that no automated test covers (clicks, keys, drag, tray, native dialogs, autostart, splash) | n/a | see rows marked `not verified` | partial | not verified (manual verification only) |

## Summary

| Status | Rows |
|--------|------|
| done | 404 |
| partial | 4 |
| different-justified | 38 |
| todo | 5 |
| **Total** | **451** |

| Section | Rows | done | partial | different-justified | todo |
|---------|------|------|---------|---------------------|------|
| Data & files | 53 | 49 | 0 | 4 | 0 |
| Settings & preferences | 39 | 39 | 0 | 0 | 0 |
| Tasks | 35 | 35 | 0 | 0 | 0 |
| Priority engine | 18 | 18 | 0 | 0 | 0 |
| To-dos & Today | 47 | 47 | 0 | 0 | 0 |
| Dashboard & views | 68 | 61 | 1 | 3 | 3 |
| Dialogs | 50 | 42 | 1 | 7 | 0 |
| Settings page | 27 | 26 | 0 | 1 | 0 |
| Backups / import / export / data-folder switch | 14 | 11 | 0 | 3 | 0 |
| Shell | 37 | 19 | 1 | 15 | 2 |
| Localization | 22 | 19 | 0 | 3 | 0 |
| Responsive | 15 | 15 | 0 | 0 | 0 |
| Tests | 26 | 23 | 1 | 2 | 0 |

### Open items (`todo` and `partial`)

| ID | Status | Feature |
|----|--------|---------|
| DV-31 | partial | Header click sort, previous manual sort kept across refresh, grouped sort keeps Group first |
| DV-32 | todo | Shift+click multi-column sort |
| DV-33 | todo | Column reorder by drag (`CanUserReorderColumns`) |
| DV-34 | todo | Column resize by drag (WPF DataGrid default) |
| DG-49 | partial | Unhandled exception dialog `Unexpected error` + log |
| SH-11 | todo | Failure to register autostart becomes a startup warning (`Automatic startup could not be configured: {0}`) |
| SH-12 | todo | `Windows did not enable NEXORA at startup…` error (packaged StartupTask state) |
| SH-16 | partial | Autostart start-hidden flag |
| TS-26 | partial | UI behaviour that no automated test covers (clicks, keys, drag, tray, native dialogs, autostart, splash) |

### Notes from the verification pass

- The bulk-checkbox cell hit area **is** implemented in `renderer/ui/shell.js:334-335` (clicking anywhere in the 42 px cell toggles the box). No automated test clicks it, so it is `done` / not verified.
- `--hidden` (autostart argument): `main.js` passes it and skips the splash, but the window is still shown in `ready-to-show`. The visible result matches PS (which also shows the window at login), so this is only a `partial` Electron-only detail.
- Two startup warnings exist as locale strings but are never raised in Electron (`Automatic startup could not be configured: {0}`, `Windows did not enable NEXORA at startup...`): `setLoginItemSettings` returns no result to report.
- Global unhandled-exception dialog uses the title `Operation failed`; PS uses `Unexpected error` (key kept in the locales, unused).
- Table: no column reorder, no column resize and no Shift+click multi-column sort (all provided for free by the WPF DataGrid).
- Backup reason labels keep the PS quirk: `pre-deletestatus` / `pre-deletepriority` never match the real reasons (`pre-delete-status`, `pre-delete-priority`), and `pre-delete-owner/project/client` and `pre-location-change` have no label, so the raw reason is shown in both apps.
