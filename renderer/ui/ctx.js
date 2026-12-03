// ctx.js - the shared context of the UI modules (set once at boot by main.js). Keeps the modules free of circular imports.
export const ctx = {
  app: null,      // App (renderer/core/app.js)
  api: null,      // api adapter (Electron preload or browser preview)
  info: null,     // { version, dataPath, platform, packaged, test, preview, ... }
  toast: () => {},          // toast(text, isError)
  refreshAll: () => {},     // redraw lists / filters after a data change
  refreshTasks: () => {},
  rebuild: () => {},        // rebuild the whole shell (language / theme / data folder change)
  afterPreferences: () => {},
};
