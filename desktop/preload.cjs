const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("neoDesktop", {
  pickDirectory: () => ipcRenderer.invoke("desktop:pick-directory"),
  // 拖拽文件登记：Electron 32+ 移除了 File.path，改用 webUtils 取磁盘路径
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || "";
    } catch {
      return "";
    }
  },
});
