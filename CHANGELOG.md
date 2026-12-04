# Changelog

All notable changes to NEXORA are listed here, newest first.

## [Unreleased]

### Fixed
- With a single row ticked, the action buttons (Open, Reminder, Complete, Duplicate, Delete) stayed disabled. A single ticked row now counts as the selected row: it is highlighted and the buttons work on it, like with several rows.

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
