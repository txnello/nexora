# Decisions and proposals

Choices made while porting NEXORA 1.0.8 (PowerShell/WPF) to Electron 2.0.0, and ideas that were **deliberately not** implemented
(the port adds no features). Where the source was ambiguous, the PowerShell behaviour was kept.

## A. Behaviour kept from PowerShell (even where odd)

| # | Decision | Why |
|---|----------|-----|
| A1 | Case-only edits of names (status, client, …) are ignored, as in PS. | Same data results in both apps. |
| A2 | `/Date(ms)/` values written by PS 5.1 are read as UTC clock fields. | Matches what the PS modules display. |
| A3 | Task codes beyond Int32 are ignored when computing the next number. | PS uses `[int]`. |
| A4 | Sorting follows the app language and emulates the .NET Framework quicksort (`psSort`) and NLS culture compare. | Identical row order to PS; covered by the differential tests. |
| A5 | Banker's rounding for scores, year-1 dates handled like .NET. | Identical numbers. |
| A6 | Text that looks like a date stays literal. | PS stores it as text. |

## B. Windows-specific replacements

| PS/WPF | Electron | Notes |
|--------|----------|-------|
| Splash window + named mutex | Splash `BrowserWindow` + `requestSingleInstanceLock` + per-folder lock file | A second launch focuses the first window. |
| `openOnStartup` (Run key) | `app.setLoginItemSettings` | Only in a packaged build, never on Linux, never in test mode. Starts with `--hidden`. |
| `hideOnClose` + NotifyIcon | `Tray` (Open NEXORA / Exit NEXORA) | Labels come from the locale files. |
| `Segoe Fluent Icons` font | Inline SVG icons | The font is not available on macOS/Linux or in a browser. |
| WPF `Calendar` | Custom calendar popup | Sunday-first in English, Monday-first in Italian; weekday names through `Intl`. |
| Registry pointer `HKCU\Software\Nexora\DataPath` | Same value, read/written through the absolute `reg.exe` path | macOS/Linux keep it in `~/.config/Nexora/data-path.json` (or `$XDG_CONFIG_HOME`); default data folder `~/Library/Application Support/Nexora` / `$XDG_DATA_HOME/Nexora`. |
| `MessageBox` | `<dialog>` modal | **Yes on the left, No on the right, Enter = Yes, Esc = No** (requested for the port; WPF order differs). |
| Window state | Opens maximized at 1700×820 when restored, minimum 780×540 | As 1.0.8. |

## C. Architecture

- **ES modules, no build step.** The renderer is plain ES modules served by a privileged `nexora://app/` protocol. A bundler would add a
  toolchain and a dependency tree for no user-visible gain. `package.json` has `"type": "module"`; the preload is CommonJS
  (`preload.cjs`) because a sandboxed preload cannot be ESM.
- **Custom protocol instead of `file://`.** `fetch` of the locale JSON does not work over `file://`, and a protocol gives one place for
  the path-traversal check and the CSP header.
- **Business logic has no DOM/Electron** (`renderer/core`). The browser preview and `node:test` import the same files.
- **The renderer never sends a path.** Folder switch, import and export show their dialogs in the main process; the renderer only gets
  an opaque "approved" result. IPC handlers validate types, lengths and paths and check the sender URL.
- **Dependencies:** only `electron` and `electron-builder`, both pinned. No native modules, no C++ compiler. The ZIP reader/writer is
  hand-written (`renderer/core/zip.js`, deflate-raw through the standard `CompressionStream`/`DecompressionStream`, no ZIP64), and it reads the .NET ZipArchive backups of the PS version.
- **Dev tooling downloads the Electron binary** (and, for installers, the NSIS tools) on first use. The app itself makes no network
  call except opening the donation link (`https` only, checked in main).
- **Phone widths are selected by viewport width only**, not by pointer type, so a desktop window narrowed to 360 px shows the phone layout.

## D. Table, lists and touch

- **Pagination instead of virtualization:** 150 rows per page, "Show more" adds 300. 2000 tasks draw 150 rows in well under a second.
  Reasons: simple, accessible, keeps sticky header and keyboard navigation trivial.
- **Cards below 768 px:** the table becomes cards (CSS only; same DOM).
- **Row menu:** right-click on desktop; a visible "more" button on touch and ≤768 px (nothing is right-click only).
- **Reorder:** HTML5 drag from the grip, Alt+Arrow on the grip, and Up/Down buttons on touch.
- **Inline edit:** double-click, plus an edit button on touch.
- **Bulk checkbox:** the whole cell is the hit area.
- **Task links** open through `shell.openExternal`, only `http`/`https`.

## E. i18n

- All visible text comes from `renderer/locales/{en,it}.json`; a test fails if `index.html` or the UI modules hardcode text.
- 11 strings that were hardcoded Italian in the TaskDialog ("New task", "e.g. …", the date error) were turned into keys
  (`tools/ui-extra-strings.json`, merged by `tools/build-locales.mjs`).
- One hardcoded English fallback remains on purpose: `NEXORA could not start:` in `renderer/main.js`, shown when the locale files
  themselves cannot be loaded.

## F. Tests that could not be ported one-to-one

- The activation-event assertion and the XAML scan of `Run-Tests.ps1` have no equivalent (no WPF, no XAML). Their intent is covered by
  `tests/i18n.test.js` (no hardcoded UI text) and the selftest (every screen renders without UI errors or overflow).
- Registry tests use a **throwaway key** (`Software\NexoraSelftest-<pid>`), deleted at the end; the real `Software\Nexora` is never touched.

## G. Browser preview (not a product)

- `npm run preview` serves `renderer/` with a localStorage adapter. **Preview data is separate from desktop data** (keys prefixed
  `nexora-preview:`) and is never written to or read from the real data folder.
- Export in the preview downloads a JSON file, not a `.zip`; import takes the same JSON. Folder switching is desktop-only.

## H. Proposals (NOT implemented)

1. Virtualized list (windowing) instead of pagination for very large data sets.
2. PWA manifest + service worker for the preview, so it installs on a phone (data would stay local to that browser).
3. Capacitor wrapper for iOS/Android with a file-based store.
4. Optional signed installers and auto-update (needs a certificate and an update server; out of scope, no network by design).
5. Swipe gestures on cards (complete / reminder).
