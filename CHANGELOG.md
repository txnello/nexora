# Changelog

All notable changes to NEXORA are listed here, newest first.

## [2.1.0] - 2026-12-04

### Added
- **Project folders:** a task can now have its own folder on disk for its files. In the task dialog, the new "Project folder" card creates the folder (optional: a task has none or one, and a folder belongs to exactly one task), opens it in the file manager, or deletes it with its content (after a confirmation). Folders are created inside the data folder, in `ProjectFolders`, named after the task ("DEV-1001 - Title"). Not available for a completed task, and not in the browser preview.
- **Retention period:** Settings → Project folders sets after how many days from the completion of a task its folder is deleted automatically: a whole number from 1 (default 30) in a numeric field, or "No limit", which asks for confirmation and warns that the folders can fill up the disk. The count starts when the task is completed, not when the folder is created: a task worked on for six months keeps its folder, and with a 3-day period the folder is deleted 3 days after the task is set to Done. Reopening the task cancels the countdown. A change of the period applies immediately.
- Deleting a task (also several at once) deletes its project folder too, and the confirmation says so. A folder deleted outside NEXORA is no longer shown by the task. Duplicating a task does not copy the folder.

### Fixed
- Deleting a project folder failed with "EPERM / permission denied" when the folder, or a file in it, was in use (a file manager window showing it, a program with a file open, a cloud-sync client such as OneDrive). The deletion is now retried, the files are deleted one by one, and if something is really still in use a clear message says to close it and try again; the link to the folder is kept so you can retry. A folder that stays held but empty is cleaned up automatically later.

### Data and compatibility
- Tasks have a new field `folder` (the folder name, empty when there is none) and the settings a new field `projectFolderRetentionDays` (a number, or `null` for no limit). Versions before this one ignore both and drop them the next time they save: the link is lost and the folders stay on disk until you delete them by hand.
- When the data folder is changed ("copy the current data"), the project folders are copied with the data. Backups and exports (.zip) contain the data files only, not the project folders.

## [2.0.2] - 2026-12-04

### Added
- **First day of the week:** a new drop-down in Settings → Appearance and preferences lets you choose which day the week starts on (Sunday by default). The calendar of the task dialog follows it. The choice is stored in `settings.json` as `weekStart` (0 = Sunday … 6 = Saturday); versions of NEXORA before this one ignore it and drop it the next time they save. Note: the Italian calendar used to start on Monday; it now starts on Sunday until you change the setting.

### Changed
- **Spacing:** more room where things were too close together: the "Last: …" line and the buttons of the reminders card, the history entries of the task dialog, the to-do rows (grip, checkbox, text), the "Closed status" checkbox and the buttons of the item dialogs, the About dialog, the notes and list of Settings → Backups and data, and the "Add from tasks" picker.
- **Row selection:** the tick box is now the selection. Clicking a row ticks it and removes the ticks of all the other rows; to select several rows, tick their boxes. The action buttons (Open, Reminder, Complete, Duplicate, Delete) and the Delete/Enter keys always act on the ticked rows: with one ticked row all five work, with several the group actions work (Open stays disabled). The highlighted rows are the ticked ones.
- The right-click menu and the "more" button keep the group when used on a ticked row of a group, and otherwise select that row alone.

### Fixed
- With a single row ticked the action buttons stayed disabled, and after ticking a row and clicking another the action was run on the clicked row instead of the ticked one.

## [2.0.1] - 2026-12-03

### Added
- **One-step installers:** `Install-Windows.cmd`, `Install-Mac.sh` and `Install-Linux.sh` build the app, install it in the user folder (no administrator rights) and create a Desktop icon; each has a `--remove` option that leaves your data untouched.
- The README explains how to install on Windows, macOS and Linux and includes the screenshots.

### Changed
- Selection checkboxes are rounded, to match the rest of the style.

## [2.0.0] - 2026-12-03

### Added
- **NEXORA for Electron:** the application is now also available as an Electron app with the same functions, the same graphics and the same data files as 1.0.8: dashboard, All tasks, My tasks, By owner/client/project, Completed, Today's to-dos (with Archived), task dialog with to-dos, Settings (statuses, priorities, clients, projects, owners, score engine, preferences, startup, backups), light and dark theme, English and Italian, the "Support NEXORA" button and the About dialog.
- **Responsive layout:** the window adapts from phone widths (360 px) to wide desktops. On narrow windows the side menu becomes a drawer, the task table becomes cards, dialogs open as bottom sheets, and every button is at least 44 px high on touch screens. Rows can be reordered with Up/Down buttons as well as by dragging, and the row menu has a visible "more" button.
- **Long lists:** lists show 150 rows at a time with a "Show more" button, so thousands of tasks stay fast.
- **Browser preview:** `npm run preview` shows the interface in a browser with its own, separate data.

### Changed
- In every Yes/No question, **Yes is on the left and No on the right**; Enter means Yes and Esc means No.
- The whole checkbox cell of a task row now toggles the selection.
- Icons are drawn as SVG, so they look the same on every system.

### Data and compatibility
- Data from 1.0.8 opens unchanged, and the Electron app writes the same files (`tasks.json`, `settings.json`, `history.json`, `Backups`, `Logs`), so both applications can use the same data folder (not at the same time). A safety backup ("Before an update") is created the first time the new version runs.
- The data folder is the same: `%LOCALAPPDATA%\Nexora` on Windows, or the folder you chose (stored in the same registry value).
- Not available: a mobile app. Only the layout is responsive.

## [1.0.8] - 2026-12-01

See the changelog of the PowerShell version for 1.0.8 and earlier.
