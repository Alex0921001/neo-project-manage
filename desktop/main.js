import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { startDesktopServer } from "./server.js";
import { resolveDataDir, configFile, configDir } from "./config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const IS_SMOKE = process.argv.includes("--smoke");

app.setName("neo-project-manage");
// 独立 userData，避开其他 Electron 应用共用的默认缓存目录
try { app.setPath("userData", path.join(configDir(), "electron-data")); } catch { /* ignore */ }

let desktopServer = null;
let mainWindow = null;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  start();
}

async function start() {
  await app.whenReady();
  if (IS_SMOKE) {
    await runSmoke();
    return;
  }
  try {
    const dataDir = resolveDataDir();
    desktopServer = await startDesktopServer({
      dataDir,
      uiDir: path.join(__dirname, "ui-dist"),
    });
    console.log(`[desktop] config: ${configFile()}`);
    console.log(`[desktop] dataDir: ${dataDir}`);
    console.log(`[desktop] local server: ${desktopServer.url}`);
    createWindow(`${desktopServer.url}/?desktop=1&token=${encodeURIComponent(desktopServer.token)}`);
  } catch (err) {
    console.error("[desktop] 启动失败:", err);
    app.quit();
  }
}

function createWindow(url) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 640,
    title: "项目管理",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, "preload.cjs"),
    },
  });
  mainWindow.loadURL(url);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  // 外部链接交给系统浏览器，窗口内不让跳走
  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\/\//i.test(target)) shell.openExternal(target);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (e, target) => {
    if (!target.startsWith(desktopServer?.url || "")) {
      e.preventDefault();
      if (/^https?:\/\//i.test(target)) shell.openExternal(target);
    }
  });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  if (desktopServer) {
    try { desktopServer.server.close(); } catch { /* ignore */ }
    desktopServer = null;
  }
});

// 数据目录选择：由 Electron 原生目录对话框完成（仅桌面窗口可用）
ipcMain.handle("desktop:pick-directory", async () => {
  const owner = BrowserWindow.getFocusedWindow() || mainWindow;
  const result = await dialog.showOpenDialog(owner, {
    title: "选择数据目录",
    properties: ["openDirectory", "createDirectory"],
  });
  if (result.canceled || !result.filePaths?.length) return "";
  return result.filePaths[0];
});

async function runSmoke() {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "neo-pm-electron-smoke-"));
  const dataDir = path.join(tmpRoot, "data");
  let code = 0;
  let srv = null;
  try {
    srv = await startDesktopServer({ dataDir, uiDir: path.join(__dirname, "ui-dist") });
    const home = await fetch(`${srv.url}/?desktop=1`);
    const html = await home.text();
    const projects = await fetch(`${srv.url}/api/projects`);
    const pj = await projects.json();
    const ok = home.status === 200 && /id="app"/.test(html) && projects.status === 200 && pj?.ok === true;
    console.log(`[electron-smoke] node=${process.versions.node} electron=${process.versions.electron} sqlite=ok home=${home.status} projects=${projects.status} ok=${ok}`);
    if (!ok) code = 1;
  } catch (err) {
    console.error("[electron-smoke] failed:", err);
    code = 1;
  } finally {
    if (srv) { try { await srv.close(); } catch { /* ignore */ } }
    try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch { /* ignore */ }
  }
  app.exit(code);
}
