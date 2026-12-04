# Technical notes (Electron port)

## Layout

```
main.js            Electron main process: window, tray, protocol, IPC, login item, single instance
preload.cjs        contextBridge: exposes window.api (store + system); CommonJS because of the sandbox
lib/paths.js       data folder resolution, registry/file pointer (absolute reg.exe path), throwaway keys for tests
lib/storage.js     FileStore: atomic writes + .bak, corrupt-JSON recovery, snapshots (.zip), folder lock, folder switch
lib/selftest.js    `npm run selftest`: drives the real app on temp data, probes overflow, takes screenshots
renderer/core/     business logic, no DOM and no Electron (shared by the app, the preview and node:test)
renderer/ui/       DOM code (h() helpers, no innerHTML); shell, task dialog, settings, today, common dialogs
renderer/api.js    picks window.api (Electron) or preview-api.js (localStorage)
renderer/locales/  en.json / it.json (all UI text)
renderer/styles/   app.css, dialogs.css, splash.css (CSS variables = the WPF tokens, dark and light)
scripts/           preview-server.mjs (static server for the browser preview)
tools/             check-imports.mjs, build-locales.mjs, dump-strings.ps1 (reads Strings.ps1 from a PS checkout)
tests/             node:test suites (see below)
```

## Process model and security

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. No `eval`, no remote content, no CDN, no telemetry.
- The renderer is served from `nexora://app/…` (privileged scheme, `protocol.handle`) with a path-traversal check and a restrictive
  CSP header (`default-src 'none'`, scripts/styles/images/fonts/connect only from `'self'`; no inline script/style — dynamic values use `style.setProperty`). The same CSP is in a `<meta>` for the preview.
- `setWindowOpenHandler` denies everything; `will-navigate` is blocked; permission requests are denied.
- IPC channels are `nexora:<name>`. Handlers return `{ok,value}` / `{ok:false,error}`; the preload throws on failure.
  Every handler checks `event.senderFrame` URL starts with `nexora://app/`, and validates types, lengths and paths.
- The renderer never provides an arbitrary path. Folder choice, import and export open their dialogs in main and keep an
  "approved" path; follow-up calls accept only that path (or files inside `Backups`).
- The only outgoing action is `shell.openExternal(https://ko-fi.com/txnello)` for the donation button and `http(s)` task links.

## Data

Same files and schema as the PowerShell app, readable and writable in both directions:
`tasks.json`, `settings.json`, `history.json`, `Backups\`, `Logs\`, `corrotto-*` (corrupt copies), `pre-upgrade` snapshots, with
`preferencesVersion`, `lastRunVersion`, `task.todos`, the `today` block, `settings.clients/projects`, `scoreValue`.

- Default folder: `%LOCALAPPDATA%\Nexora` (Windows), `~/Library/Application Support/Nexora` (macOS), `$XDG_DATA_HOME/Nexora` (Linux).
  Order: `NEXORA_DATA` (tests only) > folder chosen by the user (pointer) > `portable.flag` > default.
- Pointer: `HKCU\Software\Nexora` value `DataPath` on Windows (same as PS); a small JSON file under `~/.config/Nexora` elsewhere.
- Writes are atomic (temp file + rename) and keep a `.bak`; a corrupt file is restored from `.bak` with a warning, the corrupt copy is kept.
- PS 5.1 JSON quirks handled on read: BOM, `/Date(ms)/`, single-element arrays collapsed to objects, `null` arrays.
- Safety backups (`snapshot-*.zip`) before delete / import / the first run of a new version (`pre-upgrade`) and daily.
- **Project folders** (`<data folder>\ProjectFolders\<name>`): optional, one per task at most. The task stores only the folder NAME (`task.folder`), never a path. Names are validated twice (`renderer/core/folders.js` and again in main / `lib/projectFolders.js`): a single path segment, no separators, no reserved Windows names; links and junctions are never followed. The renderer cannot ask for any other path. Retention (`settings.projectFolderRetentionDays`, `null` = never) counts from `task.completedAt` and is checked on start, on every 30 s tick (the disk is touched only when something expired) and after a data folder change. Not included in snapshots or exports.
- A per-folder lock file plus `requestSingleInstanceLock` keep two copies from editing the same folder.

## Timers

A 30 s tick drives reminders and the midnight rollover (Today's to-dos). It compares the calendar day instead of counting
time, so it survives sleep; `powerMonitor` `resume`, window `focus` and `visibilitychange` re-run the check.

## Responsive

Breakpoints: ≤480, ≤768 (drawer + cards), ≤1020 (compact sidebar), ≤1024, desktop. Column visibility follows the WPF width
thresholds (client <1420, project <1300, owner <1180, reminders <1050, to-do <1000, priority <880). Touch targets are ≥44 px on
`(pointer: coarse)` and ≤768 px; safe-area insets, `prefers-reduced-motion` and the on-screen keyboard (`dvh`) are handled.
Containers use `min-width: 0` / `minmax(0,1fr)` so a very long unbroken string never widens a layout (the demo data has one).

## Tests

| Command | What it runs |
|---------|--------------|
| `npm test` | `tests/*.test.js`: port of `Run-Tests.ps1` (`port-*.test.js`), storage, i18n (key parity, no hardcoded text), and `differential.test.js` (compares the JS modules with `tests/fixtures/diff-expected.json`, which was produced by the REAL PowerShell 5.1 modules through `tests/tools/run-ps-oracle.ps1`; the fixture is committed, PowerShell is not needed to run the test) |
| `npm run selftest` | starts Electron on a **temporary** data folder, walks all screens and dialogs, checks overflow/UI errors, 2000-task list, JSON validity, daily backup |
| `NEXORA_SHOTS=full npm run selftest` | plus screenshots at 360×640, 390×844, 768×1024, 1024×768, 1280×800, 1920×1080, both themes and languages (`NEXORA_SELFTEST_OUT` = output folder, `NEXORA_VIEWPORTS=768x1024,…` narrows the matrix) |
| `node tools/check-imports.mjs` | every named import of the renderer exists |

Test mode (`--selftest` or `NEXORA_TEST=1`) refuses to run unless `NEXORA_DATA` is inside the OS temp folder, uses a throwaway
registry key, a temp `userData`, never registers a login item, turns `backgroundThrottling` off and exposes `window.__nx` (only when the
page URL has `?test=1`). The real data folder and the real registry key are never read or written by tests.

## Packaging

`npm run dist:win|mac|linux` (electron-builder, config in `package.json`):

- Windows: NSIS, per-user (`asInvoker`, no admin), fixed `appId` `com.txnello.nexora`, EULA from `LICENSE.txt`, wizard images from
  `build/`. Validated with `electron-builder --win --dir` and by running the unpacked exe through the selftest; the NSIS
  installer itself was not built or run here.
- macOS (`dmg`, `zip`) and Linux (`AppImage`, `deb`): configured, **not built or tested**.
- A new version creates the `pre-upgrade` snapshot the first time it runs (`lastRunVersion`).
- `deleteAppDataOnUninstall` is false: uninstalling never removes user data.
