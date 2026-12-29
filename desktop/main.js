import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, Menu, Tray, nativeImage, shell } from "electron";
import { startDesktopServer, findRunningDesktopService } from "./server.js";
import { resolveDataDir, configFile, configDir } from "./config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const IS_SMOKE = process.argv.includes("--smoke");
const IS_MCP = process.argv.includes("--mcp");
const IS_SERVER = process.argv.includes("--server");

let desktopServer = null;
let mainWindow = null;
let tray = null;
let quitting = false;

if (IS_MCP) {
  // 无窗口 MCP 模式：用 Electron 自带 Node 起 mcp-server 子进程（stdio 直通）
  const script = path.join(__dirname, "..", "mcp-server", "index.js");
  const child = spawn(process.execPath, [script], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    stdio: "inherit",
    windowsHide: true,
  });
  child.on("error", (err) => {
    console.error("[desktop-mcp] 启动失败:", err);
    process.exit(1);
  });
  child.on("exit", (code) => process.exit(code ?? 0));
} else if (IS_SERVER) {
  // 无窗口本地服务模式：由插件在桌面未启动时自动拉起，只提供 HTTP 服务与数据访问
  runHeadlessServer();
} else {
  bootElectron();
}

async function runHeadlessServer() {
  try {
    const dataDir = resolveDataDir();
    desktopServer = await startDesktopServer({ dataDir, uiDir: path.join(__dirname, "ui-dist") });
    console.log(`[desktop-server] dataDir: ${dataDir}`);
    console.log(`[desktop-server] local server: ${desktopServer.url}`);
    const shutdown = () => {
      const srv = desktopServer;
      desktopServer = null;
      if (!srv) process.exit(0);
      srv.close().then(() => process.exit(0)).catch(() => process.exit(0));
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
    // 服务监听本身保持进程存活
  } catch (err) {
    console.error("[desktop-server] 启动失败:", err);
    process.exit(1);
  }
}

function bootElectron() {
  app.setName("neo-project-manage");
  // 独立 userData，避开其他 Electron 应用共用的默认缓存目录
  try { app.setPath("userData", path.join(configDir(), "electron-data")); } catch { /* ignore */ }

  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
    return;
  }
  app.on("second-instance", () => {
    showMainWindow();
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

  app.on("window-all-closed", () => {
    // 常驻托盘：关闭窗口后不退出应用，由托盘菜单退出
  });

  app.on("before-quit", () => {
    quitting = true;
    if (tray) {
      try { tray.destroy(); } catch { /* ignore */ }
      tray = null;
    }
    if (desktopServer) {
      try { desktopServer.server.close(); } catch { /* ignore */ }
      desktopServer = null;
    }
  });

  startElectron().catch((err) => {
    console.error("[desktop] 启动失败:", err);
    app.quit();
  });
}

async function startElectron() {
  await app.whenReady();
  if (IS_SMOKE) {
    await runSmoke();
    return;
  }
  try {
    // 已有无窗口服务在运行则直接复用，避免重复启动端口
    const existing = await findRunningDesktopService();
    if (existing) {
      console.log(`[desktop] 复用已有本地服务: ${existing.url}`);
      createTray();
      createWindow(`${existing.url}/?desktop=1&token=${encodeURIComponent(existing.token)}`);
      return;
    }
    const dataDir = resolveDataDir();
    desktopServer = await startDesktopServer({
      dataDir,
      uiDir: path.join(__dirname, "ui-dist"),
    });
    console.log(`[desktop] config: ${configFile()}`);
    console.log(`[desktop] dataDir: ${dataDir}`);
    console.log(`[desktop] local server: ${desktopServer.url}`);
    createTray();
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
  // 点关闭按钮时隐藏到托盘，不退出进程
  mainWindow.on("close", (e) => {
    if (quitting) return;
    e.preventDefault();
    mainWindow.hide();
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

function showMainWindow() {
  if (!mainWindow) {
    if (desktopServer) {
      createWindow(`${desktopServer.url}/?desktop=1&token=${encodeURIComponent(desktopServer.token)}`);
    }
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createTray() {
  try {
    const iconPath = path.join(__dirname, "assets", "icon.ico");
    const icon = nativeImage.createFromPath(iconPath);
    tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
    tray.setToolTip("项目管理");
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: "打开主界面", click: showMainWindow },
      { type: "separator" },
      { label: "退出", click: () => { quitting = true; app.quit(); } },
    ]));
    tray.on("click", showMainWindow);
    tray.on("double-click", showMainWindow);
  } catch (err) {
    console.warn("[desktop] 创建托盘失败:", err?.message || err);
  }
}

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
