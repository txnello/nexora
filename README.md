# NEXORA (Electron)

**EN** · [IT](#italiano)

**A smarter way to decide what to work on next.** This is the Electron port (v2.0.0) of NEXORA, the Windows PowerShell/WPF task app.
It has the same functions, the same look and the same data files as 1.0.8, with a responsive layout. Free, no account, no network
(except the optional donation link).

## Run it

Requires [Node.js](https://nodejs.org/) 20 or later.

```
Nexora.cmd        (Windows: installs dependencies on first run, then starts)
./Nexora.sh       (macOS / Linux)
npm install && npm start
```

| Command | Purpose |
|---------|---------|
| `npm test` | unit, ported `Run-Tests.ps1` and differential tests |
| `npm run selftest` | drives the real app on temporary data and checks every screen |
| `npm run preview` | browser preview of the UI (see below) |
| `npm run dist:win` / `dist:mac` / `dist:linux` | installers via electron-builder (`dist/`) |

## Your data

Same files as the PowerShell version (`tasks.json`, `settings.json`, `history.json`, `Backups`, `Logs`), so you can open the same
folder with either app. Default folder: `%LOCALAPPDATA%\Nexora` on Windows, the standard user-data folder on macOS/Linux. Close one app
before opening the same folder in the other. Going back to an older PowerShell version drops fields it does not know (see CHANGELOG).

## Browser preview

`npm run preview` serves the UI at `http://127.0.0.1:<port>` with a localStorage adapter. **Preview data lives in the browser only and
is separate from the desktop data.** Use it to check the responsive layout on a phone-sized window or from a device on your network
(`--host 0.0.0.0`, your responsibility).

## What mobile is NOT

There is **no mobile app and no mobile build**. The layout is responsive and works in a narrow window or a phone browser pointed at the
preview, but: no installable app, no file-system data folder, no tray, no autostart, no backup/folder switching, no sync, and the preview
data stays inside that one browser. Real phone use would need a PWA (offline cache + install) or a Capacitor wrapper with its own store.

## Status

Windows desktop is tested (selftest, packaged unpacked build). macOS and Linux build configs exist but were **not built or tested**; the
NSIS installer was configured but not built. See [docs/PARITY.md](docs/PARITY.md), [docs/DECISIONS.md](docs/DECISIONS.md),
[docs/TECHNICAL.md](docs/TECHNICAL.md). License: see [LICENSE.txt](LICENSE.txt).

---

## Italiano

**Un modo più intelligente per decidere su cosa lavorare.** Questa è la versione Electron (v2.0.0) di NEXORA, l'app Windows in
PowerShell/WPF: stesse funzioni, stessa grafica e stessi file dati della 1.0.8, con interfaccia responsive. Gratuita, senza account,
senza rete (tranne il link facoltativo per la donazione).

### Avvio

Serve [Node.js](https://nodejs.org/) 20 o successivo.

```
Nexora.cmd        (Windows: installa le dipendenze al primo avvio, poi parte)
./Nexora.sh       (macOS / Linux)
npm install && npm start
```

`npm test` esegue i test; `npm run selftest` avvia l'app vera su dati temporanei e controlla ogni schermata; `npm run preview` apre
l'anteprima nel browser; `npm run dist:win|mac|linux` crea gli installer.

### Dati

Stessi file della versione PowerShell: puoi aprire la stessa cartella con entrambe le app (chiudi una prima di aprire l'altra).
Cartella predefinita: `%LOCALAPPDATA%\Nexora` su Windows, la cartella dati utente standard su macOS/Linux.

### Anteprima nel browser

I dati dell'anteprima restano nel browser e sono **separati** da quelli dell'app desktop.

### Cosa il mobile NON è

**Non esiste un'app mobile né una build mobile.** Il layout è responsive e funziona in una finestra stretta o nel browser di un telefono
collegato all'anteprima, ma non c'è app installabile, cartella dati su file system, tray, avvio automatico, backup, cambio cartella o
sincronizzazione; i dati dell'anteprima restano in quel solo browser. Per un uso reale su telefono servirebbero una PWA o un
wrapper Capacitor con un proprio archivio.

### Stato

Windows desktop è testato. Le configurazioni macOS e Linux esistono ma **non sono state compilate né provate**; l'installer NSIS è
configurato ma non è stato generato. Vedi `docs/PARITY.md`, `docs/DECISIONS.md`, `docs/TECHNICAL.md`.
