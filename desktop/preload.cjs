"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("fk", {
  initial: () => ipcRenderer.invoke("initial"),
  chooseDrive: () => ipcRenderer.invoke("choose-drive"),
  setKey: (text) => ipcRenderer.invoke("set-key", text),
  remember: (on) => ipcRenderer.invoke("remember", on),
  forgetKey: () => ipcRenderer.invoke("forget-key"),
  save: (ids) => ipcRenderer.invoke("save", ids),
  open: (id) => ipcRenderer.invoke("open", id),
  openLink: (name) => ipcRenderer.invoke("open-link", name),
  showFolder: (folder) => ipcRenderer.invoke("show-folder", folder),
  onProgress: (fn) => ipcRenderer.on("progress", (_event, p) => fn(p)),
});
