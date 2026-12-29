const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("neoDesktop", {
  pickDirectory: () => ipcRenderer.invoke("desktop:pick-directory"),
});
