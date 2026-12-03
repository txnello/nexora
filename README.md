<img width="793" height="414" alt="HomeDark" src="https://github.com/user-attachments/assets/92579bfe-ea07-4f02-844e-8060ae60cda6" />

# NEXORA

**EN** · [IT](#italiano)

**A smarter way to decide what to work on next.**

NEXORA is a free desktop app for organizing tasks and seeing what needs your attention first. Its automatic score ranks open tasks using priority, due dates, reminders and age, so urgent work is easier to spot. This is the Electron version (v2.0.1) for **Windows, macOS and Linux**: same functions, same look and same data files as the Windows PowerShell/WPF version 1.0.8 (kept in `Legacy (Windows only)`), with a responsive layout.

> **Completely free. No subscription and no paid features.** No account, no telemetry, no network calls except the optional donation link. If NEXORA is useful to you, you can support its development with a donation: **[Support NEXORA](https://ko-fi.com/txnello)**

## Why NEXORA?

- **Know what to focus on:** an automatic, configurable score ranks tasks by priority, deadline, reminders and age.
- **Make it yours:** customize statuses, priority levels, clients, projects, owners, date format, colors, scoring weights and a score weight for each status.
- **Keep work organized:** assign each task to a client, a project and an owner, then group, search and filter by any of them. Task history, reminders, completion dates and optional links are included.
- **Break work into steps and plan your day:** a to-do checklist inside every task, plus **Today's to-dos** with an archive for what you did not finish.
- **Stay in control of your data:** everything is stored locally. Choose the data folder, create and restore backups, export and import.
- **Light and dark theme, English and Italian.**

## Install

Every installer script below works **without administrator rights**, installs only in your user folder and **never touches your data**. The first run needs an internet connection (npm downloads Electron) and [Node.js](https://nodejs.org/) 20 or later. Get the project with **Code → Download ZIP** (then extract it) or `git clone`, open a terminal in that folder and:

### Windows 10 / 11

```
Install-Windows.cmd
```

(or double-click it). It builds the app, installs it in `%LOCALAPPDATA%\Programs\NEXORA-2`, and creates **NEXORA 2** on the Desktop and in the Start menu. It does not touch the old PowerShell version installed in Program Files. To remove: `Install-Windows.cmd --remove`.

### macOS

```
bash Install-Mac.sh
```

It builds the app, installs `NEXORA.app` in `~/Applications` and puts a **NEXORA** icon on the Desktop. macOS may ask to let Terminal control Finder (only for the Desktop icon). The app is built on your Mac and is not signed. To remove: `bash Install-Mac.sh --remove`.

### Linux

```
bash Install-Linux.sh
```

It builds the app, installs it in `~/.local/opt/NEXORA`, adds **NEXORA** to the applications menu and puts an icon on the Desktop (on GNOME, right-click it once and choose *Allow Launching*). To remove: `bash Install-Linux.sh --remove`.
If NEXORA does not start on a recent Ubuntu, AppArmor may be blocking user namespaces for Electron apps: allow it for the installed binary with an AppArmor profile, or as a last resort start it with `--no-sandbox` (this weakens the app's security, so prefer the profile).

### Without installing

```
Nexora.cmd          (Windows)
./Nexora.sh         (macOS / Linux)
npm install && npm start
```

Runs straight from the folder; dependencies are installed on the first run.

### Status of each platform

| Platform | State |
|----------|-------|
| Windows | Built and tested: tests, selftest on the real app, packaged unpacked build, the install script (on temporary folders) |
| macOS | Script and build config written, **not tested on a real Mac** |
| Linux | Script and build config written, **not tested on a real Linux system** |

Ready-made installers (`.exe` NSIS, `.dmg`, AppImage, `.deb`) can be produced with `npm run dist:win`, `dist:mac`, `dist:linux`, but they were not built here and are not signed.

## Your data

Same files as the PowerShell version (`tasks.json`, `settings.json`, `history.json`, `Backups`, `Logs`), so you can open the same folder with either app (close one before opening the other). Default folder: `%LOCALAPPDATA%\Nexora` on Windows, `~/Library/Application Support/Nexora` on macOS, `~/.local/share/Nexora` on Linux; you can pick another folder in Settings. A safety backup is created before deleting, importing and the first time a new version runs. Going back to an older PowerShell version drops the fields it does not know (see the CHANGELOG).

If you choose a cloud-synchronized folder, that synchronization is provided by your own cloud service; close NEXORA on other devices before using the same folder, to avoid conflicting edits.

## Develop

| Command | Purpose |
|---------|---------|
| `npm test` | unit, ported `Run-Tests.ps1` and differential tests |
| `npm run selftest` | drives the real app on temporary data and checks every screen |
| `npm run preview` | browser preview of the UI (see below) |

See [docs/TECHNICAL.md](docs/TECHNICAL.md).

### Browser preview

`npm run preview` serves the UI at `http://127.0.0.1:<port>` with a localStorage adapter. **Preview data lives in the browser only and is separate from the desktop data.** Use it to check the responsive layout in a narrow window.

### What mobile is NOT

There is **no mobile app and no mobile build**. The layout is responsive and works in a narrow window or a phone browser pointed at the preview, but: no installable app, no file-system data folder, no tray, no autostart, no backup/folder switching, no sync, and the preview data stays inside that one browser. Real phone use would need a PWA (offline cache + install) or a Capacitor wrapper with its own store.

## Screenshots

The screenshots show the Windows version 1.0.8; the Electron version looks the same.

<details>
   <summary>Screenshots</summary>
   <img width="792" height="413" alt="TaskDark" src="https://github.com/user-attachments/assets/05063150-37bb-4e70-8d63-c4242cb86d2b" />
   <img width="792" height="411" alt="HomeLight" src="https://github.com/user-attachments/assets/c7559188-db5a-4959-9aef-3905c3b340a2" />
   <img width="791" height="411" alt="ByOwnerLight" src="https://github.com/user-attachments/assets/07cb1664-4f0b-4dca-9d36-2f65b45e94aa" />
   <img width="793" height="412" alt="SettingsDark" src="https://github.com/user-attachments/assets/5436e716-8aa5-499b-8207-62aaf950756c" />
   <img width="792" height="412" alt="ScoreDark" src="https://github.com/user-attachments/assets/44b286c3-4d1c-47f4-a52c-7cde5233ca94" />
</details>

## Changelog

See [CHANGELOG.md](CHANGELOG.md). License: see [LICENSE.txt](LICENSE.txt).

---

## Italiano

**Un modo più intelligente per decidere su cosa lavorare.**

NEXORA è un'app desktop gratuita per organizzare le attività e vedere subito cosa richiede attenzione. Un punteggio automatico ordina i task aperti per priorità, scadenza, solleciti ed età. Questa è la versione Electron (v2.0.1) per **Windows, macOS e Linux**: stesse funzioni, stessa grafica e stessi file dati della versione Windows PowerShell/WPF 1.0.8 (nella cartella `Legacy (Windows only)`), con interfaccia responsive.

> **Completamente gratuita. Nessun abbonamento, nessuna funzione a pagamento.** Senza account, senza telemetria, senza chiamate di rete tranne il link facoltativo per la donazione: **[Sostieni NEXORA](https://ko-fi.com/txnello)**

### Perché NEXORA?

- **Sai su cosa concentrarti:** punteggio automatico e configurabile (priorità, scadenza, solleciti, età).
- **Personalizzabile:** stati, priorità, clienti, progetti, referenti, formato data, colori, pesi del punteggio e peso per ogni stato.
- **Lavoro in ordine:** cliente, progetto e referente per ogni task; raggruppa, cerca e filtra. Storico, solleciti, date di completamento e link.
- **Passi e giornata:** checklist di to-do dentro ogni task e pagina **Da fare oggi** con archivio.
- **Dati sotto controllo:** tutto in locale; scegli la cartella dati, backup e ripristino, esporta e importa.
- **Tema chiaro e scuro, italiano e inglese.**

### Installazione

Tutti gli script **non richiedono diritti di amministratore**, installano solo nella tua cartella utente e **non toccano i tuoi dati**. Al primo avvio serve internet (npm scarica Electron) e [Node.js](https://nodejs.org/) 20 o successivo. Scarica il progetto (**Code → Download ZIP** e decomprimi, oppure `git clone`), apri un terminale nella cartella e:

- **Windows 10 / 11:** `Install-Windows.cmd` (anche con doppio clic). Installa in `%LOCALAPPDATA%\Programs\NEXORA-2` e crea l'icona **NEXORA 2** sul Desktop e nel menu Start, senza toccare la vecchia versione PowerShell. Rimozione: `Install-Windows.cmd --remove`.
- **macOS:** `bash Install-Mac.sh`. Installa `NEXORA.app` in `~/Applications` e crea l'icona **NEXORA** sul Desktop; macOS può chiedere di far controllare Finder al Terminale (serve solo per l'icona). L'app è compilata sul tuo Mac e non è firmata. Rimozione: `bash Install-Mac.sh --remove`.
- **Linux:** `bash Install-Linux.sh`. Installa in `~/.local/opt/NEXORA`, aggiunge NEXORA al menu applicazioni e un'icona sul Desktop (su GNOME: tasto destro → *Consenti l'avvio*). Rimozione: `bash Install-Linux.sh --remove`. Se su Ubuntu recente non parte, AppArmor può bloccare gli user namespace: crea un profilo AppArmor per il binario, oppure come ultima risorsa avvia con `--no-sandbox` (riduce la sicurezza).
- **Senza installare:** `Nexora.cmd` (Windows), `./Nexora.sh` (macOS/Linux) oppure `npm install && npm start`.

**Stato:** Windows è compilato e testato (compreso lo script di installazione, su cartelle temporanee). macOS e Linux hanno script e configurazione ma **non sono stati provati su un sistema reale**. Gli installer pronti (`.exe`, `.dmg`, AppImage, `.deb`) si creano con `npm run dist:win|mac|linux`, non firmati e non generati qui.

### Dati

Stessi file della versione PowerShell: puoi aprire la stessa cartella con entrambe le app (chiudi una prima di aprire l'altra). Cartella predefinita: `%LOCALAPPDATA%\Nexora` su Windows, `~/Library/Application Support/Nexora` su macOS, `~/.local/share/Nexora` su Linux; puoi sceglierne un'altra in Impostazioni. Un backup di sicurezza viene creato prima di eliminare, importare e al primo avvio di una nuova versione.

### Anteprima nel browser

`npm run preview`: i dati dell'anteprima restano nel browser e sono **separati** da quelli dell'app desktop.

### Cosa il mobile NON è

**Non esiste un'app mobile né una build mobile.** Il layout è responsive e funziona in una finestra stretta o nel browser di un telefono collegato all'anteprima, ma non c'è app installabile, cartella dati su file system, tray, avvio automatico, backup, cambio cartella o sincronizzazione; i dati dell'anteprima restano in quel solo browser. Per un uso reale su telefono servirebbero una PWA o un wrapper Capacitor con un proprio archivio.

### Screenshot

Gli screenshot mostrano la versione Windows 1.0.8; la versione Electron è identica nell'aspetto. Sono nella sezione *Screenshots* sopra.

Documentazione tecnica: `docs/TECHNICAL.md`.
