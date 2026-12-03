// api.js - the adapter the renderer talks to. Two implementations behind one contract (docs/TECHNICAL.md, "api adapter"):
//   - Electron: window.api, injected by preload.cjs (IPC to the main process, real files)
//   - Browser preview: preview-api.js (localStorage; used when window.api is missing, e.g. `npm run preview` or a phone browser)
// The renderer never imports Node or Electron.
export async function loadApi() {
  if (typeof window !== 'undefined' && window.api && window.api.kind === 'electron') return window.api;
  const { createPreviewApi } = await import('./preview-api.js');
  return createPreviewApi();
}
