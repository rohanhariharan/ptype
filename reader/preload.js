const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("reader", {
  open: () => ipcRenderer.invoke("dialog:open"),
  read: (path) => ipcRenderer.invoke("file:read", path),
  save: (path, text) => ipcRenderer.invoke("file:save", { path, text }),
  saveAs: (text, suggested) => ipcRenderer.invoke("file:saveAs", { text, suggested }),
  external: (url) => ipcRenderer.invoke("shell:external", url),
  theme: () => ipcRenderer.invoke("app:theme"),
  reveal: (path) => ipcRenderer.invoke("shell:reveal", path),
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return null;
    }
  },
  onOpened: (cb) => ipcRenderer.on("file:opened", (_e, payload) => cb(payload)),
  onChanged: (cb) => ipcRenderer.on("file:changed", (_e, payload) => cb(payload)),
  ai: (payload) => ipcRenderer.invoke("ai:run", payload),
  chat: (payload) => ipcRenderer.invoke("ai:chat", payload),
  cancelChat: (id) => ipcRenderer.invoke("ai:cancel", id),
  onDelta: (cb) => ipcRenderer.on("ai:delta", (_e, payload) => cb(payload)),
  models: () => ipcRenderer.invoke("ai:models"),
  pickFolder: () => ipcRenderer.invoke("folder:pick"),
  libraryList: (path) => ipcRenderer.invoke("library:list", path),
  menuState: (state) => ipcRenderer.invoke("menu:state", state),
  asset: (payload) => ipcRenderer.invoke("asset:write", payload),
  watch: (path) => ipcRenderer.invoke("file:watch", path),
  onMenu: (name, cb) => ipcRenderer.on(`menu:${name}`, (_e, arg) => cb(arg)),
});
