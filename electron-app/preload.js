'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// The renderer talks to the engine over HTTP; the main process only owns the
// things a web page cannot do: which port the engine landed on, and the native
// folder picker.
contextBridge.exposeInMainWorld('desktop', {
  base: () => ipcRenderer.invoke('engine:base'),
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  openPath: (p) => ipcRenderer.invoke('shell:openPath', p),
  platform: process.platform,
  computer: (action, query) => ipcRenderer.invoke('computer:ask', action, query),
  computerIcon: (key) => ipcRenderer.invoke('computer:icon', key),
  /** Main asks the shell to show a page in the browser panel. */
  onOpenUrl: (cb) => ipcRenderer.on('app:open-url', (_e, url) => cb(url)),

  // the in-app browser (a real Chromium view owned by the main process)
  browser: {
    open: (url, rect) => ipcRenderer.invoke('browser:open', { url, rect }),
    bounds: (rect) => ipcRenderer.invoke('browser:bounds', rect),
    navigate: (url) => ipcRenderer.invoke('browser:navigate', url),
    action: (name) => ipcRenderer.invoke('browser:action', name),
    close: () => ipcRenderer.invoke('browser:close'),
    onState: (cb) => {
      const handler = (_e, state) => cb(state);
      ipcRenderer.on('browser:state', handler);
      return () => ipcRenderer.removeListener('browser:state', handler);
    },
  },
});
