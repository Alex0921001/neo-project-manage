import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import registerPluginUiRoutes from "../routes/ui.js";
import { createHostFs } from "../lib/host-fs.js";
import { configFile, defaultDataDir, readConfig, writeConfig } from "./config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".map": "application/json; charset=utf-8",
};

const LOCAL_ORIGIN_RE = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i;
// 数据目录里这些临时/缓存项不参与「空目录」判断与复制
const IGNORED_NAMES = new Set([".pick", ".scratch", "desktop-service.json"]);

function setCorsHeaders(c, origin) {
  c.header("Access-Control-Allow-Origin", origin);
  c.header("Vary", "Origin");
  c.header("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  c.header("Access-Control-Allow-Headers", "Content-Type, X-Neo-Desktop-Token, X-Request-Id");
  c.header("Access-Control-Max-Age", "600");
}

const DISCOVERY_FILE = "desktop-service.json";
const APP_POINTER_FILE = "desktop-app.json";

/** 可能的插件 app-data 目录（桌面端写入发现文件，供插件后端读取） */
function candidatePluginDataDirs() {
  const dirs = [];
  const push = (p) => { if (p) dirs.push(path.resolve(p)); };
  push(process.env.NEO_PM_PLUGIN_DATA_DIR);
  for (const k of ["HANAKO_HOME", "HANA_HOME"]) {
    if (process.env[k]) push(path.join(process.env[k], "app-data", "neo-project-manage-v2"));
  }
  try {
    const cfg = readConfig();
    if (cfg.pluginDataDir) push(cfg.pluginDataDir);
  } catch { /* ignore */ }
  push(path.join(os.homedir(), ".hanako", "app-data", "neo-project-manage-v2"));
  push(path.join(os.homedir(), ".hanako-dev", "app-data", "neo-project-manage-v2"));
  return [...new Set(dirs)];
}

function discoveryTargetDirs() {
  if (process.env.NEO_PM_PLUGIN_DATA_DIR) return [path.resolve(process.env.NEO_PM_PLUGIN_DATA_DIR)];
  return candidatePluginDataDirs();
}

function writeDiscoveryFiles(url, token, dataDir) {
  const payload = JSON.stringify({ url, token, pid: process.pid, dataDir, updatedAt: new Date().toISOString() }, null, 2);
  for (const dir of discoveryTargetDirs()) {
    try {
      if (dir !== path.resolve(process.env.NEO_PM_PLUGIN_DATA_DIR || "" ) && !fs.existsSync(dir)) continue;
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, DISCOVERY_FILE), payload, "utf-8");
      // 同时写持久指针：插件在桌面服务未启动时用它拉起无窗口服务
      const pointer = JSON.stringify({ exePath: process.execPath, version: readVersion(), updatedAt: new Date().toISOString() }, null, 2);
      fs.writeFileSync(path.join(dir, APP_POINTER_FILE), pointer, "utf-8");
    } catch { /* 单个目录不可写不影响桌面运行 */ }
  }
}

/** 检查已运行的桌面服务（用于 GUI 复用无窗口服务，避免重复端口） */
export async function findRunningDesktopService() {
  for (const dir of discoveryTargetDirs()) {
    try {
      const f = path.join(dir, DISCOVERY_FILE);
      if (!fs.existsSync(f)) continue;
      const info = JSON.parse(fs.readFileSync(f, "utf-8"));
      if (!info?.url || !info?.token) continue;
      if (info.pid) {
        try { process.kill(info.pid, 0); } catch { continue; }
      }
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 1200);
      try {
        const res = await fetch(`${info.url}/api/desktop/ping`, { signal: ctrl.signal });
        if (res.ok) return info;
      } finally {
        clearTimeout(t);
      }
    } catch { /* 试下一个候选目录 */ }
  }
  return null;
}

function removeDiscoveryFiles() {
  for (const dir of discoveryTargetDirs()) {
    try {
      const f = path.join(dir, DISCOVERY_FILE);
      if (!fs.existsSync(f)) continue;
      const info = JSON.parse(fs.readFileSync(f, "utf-8"));
      if (info?.pid === process.pid) fs.rmSync(f, { force: true });
    } catch { /* ignore */ }
  }
}

/** 解析静态 UI 目录：优先 desktop/ui-dist，回退 v2 构建产物，再回退 frontend/dist */
export function resolveUiDir(explicit) {
  const candidates = [
    explicit,
    path.join(__dirname, "ui-dist"),
    path.join(ROOT, "dist", "neo-project-manage-v2", "ui"),
    path.join(ROOT, "frontend", "dist"),
  ].filter(Boolean);
  for (const dir of candidates) {
    try {
      if (fs.existsSync(path.join(dir, "index.html"))) return dir;
    } catch { /* 继续试下一个 */ }
  }
  return null;
}

/** 检查目标数据目录：是否存在、是否为空、是否已有项目数据 */
export function inspectDataDir(target) {
  const raw = String(target || "").trim();
  if (!raw) return { ok: false, error: "请输入数据目录路径" };
  if (!path.isAbsolute(raw)) return { ok: false, error: "请使用绝对路径" };
  const dir = path.resolve(raw);
  let stat = null;
  try { stat = fs.statSync(dir); } catch { /* 不存在 */ }
  if (stat && !stat.isDirectory()) return { ok: false, error: "目标路径不是目录" };
  const exists = !!stat;
  let visibleEntries = [];
  if (exists) {
    try {
      visibleEntries = fs.readdirSync(dir).filter((n) => !IGNORED_NAMES.has(n));
    } catch (e) {
      return { ok: false, error: `无法读取目录: ${e.message}` };
    }
  }
  const hasData = exists && visibleEntries.includes("projects.sqlite");
  let fileCount = 0;
  let sizeBytes = 0;
  if (exists) {
    const walk = (d) => {
      let list;
      try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      for (const ent of list) {
        if (IGNORED_NAMES.has(ent.name)) continue;
        const full = path.join(d, ent.name);
        if (ent.isDirectory()) walk(full);
        else {
          try {
            const st = fs.statSync(full);
            fileCount += 1;
            sizeBytes += st.size;
          } catch { /* 单个文件读不到不影响整体判断 */ }
        }
      }
    };
    walk(dir);
  }
  return {
    ok: true,
    data: {
      path: dir,
      exists,
      isEmpty: visibleEntries.length === 0,
      hasData,
      fileCount,
      sizeBytes,
    },
  };
}

/** 复制数据目录（保留当前目录不动；跳过临时目录与 SQLite 瞬时文件） */
export function copyDataDir(src, dest) {
  const s = path.resolve(src);
  const d = path.resolve(dest);
  if (s === d) throw new Error("源目录与目标目录相同");
  fs.mkdirSync(d, { recursive: true });
  fs.cpSync(s, d, {
    recursive: true,
    force: false,
    errorOnExist: false,
    filter: (source) => {
      const base = path.basename(source);
      if (IGNORED_NAMES.has(base)) return false;
      if (base.endsWith("-wal") || base.endsWith("-shm")) return false;
      return true;
    },
  });
  if (!fs.existsSync(path.join(d, "projects.sqlite"))) {
    throw new Error("复制完成但目标目录缺少 projects.sqlite");
  }
}

/**
 * 启动桌面本地服务。
 * @param {object} opts
 * @param {string} opts.dataDir 数据目录
 * @param {string} [opts.uiDir] 前端构建产物目录
 * @param {number} [opts.port] 端口，默认 0 随机
 * @param {string} [opts.token] 跨源访问令牌
 */
export async function startDesktopServer(opts = {}) {
  if (!opts.dataDir) throw new Error("缺少 dataDir");
  const initialDir = path.resolve(opts.dataDir);
  fs.mkdirSync(initialDir, { recursive: true });
  const token = opts.token || crypto.randomBytes(24).toString("hex");
  const uiDir = resolveUiDir(opts.uiDir);
  const log = {
    debug: (...args) => console.debug("[desktop]", ...args),
    info: (...args) => console.log("[desktop]", ...args),
    warn: (...args) => console.warn("[desktop]", ...args),
    error: (...args) => console.error("[desktop]", ...args),
  };

  const state = {
    app: null,
    data: null,
    dataDir: initialDir,
  };

  function buildApp(dataDir) {
    const app = new Hono();

    // 同源根路径访问由 Electron 窗口自身完成；跨源访问（Hana 插件 iframe）需要令牌与 CORS
    app.use("*", async (c, next) => {
      const origin = c.req.header("origin") || "";
      const isLocalOrigin = LOCAL_ORIGIN_RE.test(origin);
      const host = c.req.header("host") || "";
      const sameOrigin = !origin || origin === `http://${host}` || origin === `https://${host}`;
      const crossLocal = isLocalOrigin && !sameOrigin;

      if (crossLocal) setCorsHeaders(c, origin);
      if (c.req.method === "OPTIONS") {
        return c.body(null, crossLocal ? 204 : 403);
      }
      if (crossLocal && c.req.path.startsWith("/api/")) {
        const supplied = c.req.header("x-neo-desktop-token") || c.req.query("token") || "";
        if (!supplied || supplied !== token) {
          return c.json({ ok: false, error: "未授权的桌面服务请求" }, 401);
        }
      }
      await next();
    });

    // ===== 桌面管理接口 =====
    app.get("/api/desktop/ping", (c) => c.json({
      ok: true,
      data: {
        app: "neo-project-manage-desktop",
        version: readVersion(),
        dataDir: state.dataDir,
        pid: process.pid,
      },
    }));
    app.get("/api/desktop/info", (c) => c.json({
      ok: true,
      data: {
        app: "neo-project-manage-desktop",
        version: readVersion(),
        dataDir: state.dataDir,
        defaultDataDir: defaultDataDir(),
        configFile: configFile(),
      },
    }));
    app.post("/api/desktop/inspect-dir", async (c) => {
      let body;
      try { body = await c.req.json(); } catch { return c.json({ ok: false, error: "请求体不是合法 JSON" }, 400); }
      const r = inspectDataDir(body?.path);
      return c.json(r, r.ok ? 200 : 400);
    });
    app.post("/api/desktop/switch-dir", async (c) => {
      let body;
      try { body = await c.req.json(); } catch { return c.json({ ok: false, error: "请求体不是合法 JSON" }, 400); }
      const mode = String(body?.mode || "");
      if (!["copy", "use-existing", "use-empty"].includes(mode)) {
        return c.json({ ok: false, error: "不支持的切换方式" }, 400);
      }
      const r = switchDataDir(body?.path, mode);
      return c.json(r, r.ok ? 200 : 400);
    });

    const ctx = {
      dataDir,
      log,
      pluginId: "neo-project-manage-desktop",
      pluginKey: "desktop",
      hostFs: createHostFs(null),
    };
    // 复用现有全部业务路由（含 /api/* 与 /page）
    const data = registerPluginUiRoutes(app, ctx);

    // 静态 UI（根路径）
    app.get("*", (c) => {
      const method = c.req.method;
      if (method !== "GET" && method !== "HEAD") return c.json({ ok: false, error: "not found" }, 404);
      if (!uiDir) return c.text("UI build not found. Run: node desktop/build-ui.mjs", 500);
      let rel = decodeURIComponent(c.req.path || "/");
      if (rel === "/" || rel === "") rel = "/index.html";
      const uiRoot = path.resolve(uiDir);
      const filePath = path.resolve(uiRoot, "." + rel);
      const inside = filePath === uiRoot || filePath.startsWith(uiRoot + path.sep);
      if (!inside || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        if (!rel.startsWith("/assets/") && !path.extname(rel)) {
          const idx = path.join(uiRoot, "index.html");
          if (fs.existsSync(idx)) {
            return c.body(fs.readFileSync(idx), 200, {
              "Content-Type": MIME[".html"],
              "Cache-Control": "no-store",
            });
          }
        }
        return c.json({ ok: false, error: "not found" }, 404);
      }
      const ext = path.extname(filePath).toLowerCase();
      const isHtml = ext === ".html";
      return c.body(fs.readFileSync(filePath), 200, {
        "Content-Type": MIME[ext] || "application/octet-stream",
        "Cache-Control": isHtml ? "no-store" : "public, max-age=3600",
      });
    });

    fs.mkdirSync(dataDir, { recursive: true });
    return { app, data };
  }

  function recreateApp(dir) {
    const built = buildApp(dir);
    state.app = built.app;
    state.data = built.data;
    state.dataDir = dir;
  }

  function closeCurrentData() {
    try { state.data?.close?.(); } catch (e) {
      log.warn("关闭当前数据连接失败:", e?.message || e);
    }
    state.data = null;
  }

  function restoreOldApp(oldDir) {
    try {
      recreateApp(oldDir);
    } catch (e) {
      log.error("恢复原数据目录失败:", e?.message || e);
    }
  }

  function switchDataDir(rawPath, mode) {
    const checked = inspectDataDir(rawPath);
    if (!checked.ok) return checked;
    const info = checked.data;
    const target = info.path;
    const oldDir = state.dataDir;
    if (target === oldDir) {
      return { ok: true, data: { dataDir: target, changed: false } };
    }

    if (mode === "copy") {
      if (info.hasData) return { ok: false, error: "目标目录已有项目数据，请选择「使用该目录已有数据」" };
      if (!info.isEmpty) return { ok: false, error: "目标目录不为空，请选择空目录" };
    } else if (mode === "use-existing") {
      if (!info.hasData) return { ok: false, error: "目标目录没有项目数据（缺少 projects.sqlite）" };
    } else if (mode === "use-empty") {
      if (!info.isEmpty) return { ok: false, error: "目标目录不为空，无法按空目录切换" };
    }

    // 先关闭当前数据库，避免复制到未落盘的 WAL 数据
    closeCurrentData();
    try {
      if (mode === "copy") copyDataDir(oldDir, target);
      const built = buildApp(target);
      try {
        writeConfig({ dataDir: target });
      } catch (e) {
        try { built.data?.close?.(); } catch { /* ignore */ }
        throw new Error(`写入配置失败: ${e.message}`);
      }
      state.app = built.app;
      state.data = built.data;
      state.dataDir = target;
      log.info(`数据目录已切换: ${oldDir} -> ${target} (${mode})`);
      return { ok: true, data: { dataDir: target, changed: true, previousDataDir: oldDir, mode } };
    } catch (e) {
      restoreOldApp(oldDir);
      return { ok: false, error: e?.message || String(e) };
    }
  }

  recreateApp(initialDir);

  let server;
  const port = await new Promise((resolve, reject) => {
    try {
      server = serve({
        fetch: (request, env, executionCtx) => state.app.fetch(request, env, executionCtx),
        hostname: "127.0.0.1",
        port: opts.port ?? 0,
      }, (info) => {
        resolve(info.port);
      });
      server.on("error", reject);
    } catch (e) {
      reject(e);
    }
  });
  const url = `http://127.0.0.1:${port}`;
  // 开发调试模式不写发现文件/程序指针，避免把生产安装版指向开发 electron.exe
  if (opts.writeDiscovery !== false) writeDiscoveryFiles(url, token, state.dataDir);
  return {
    server,
    port,
    token,
    get dataDir() { return state.dataDir; },
    uiDir,
    url,
    inspectDataDir,
    close: () => new Promise((resolve) => {
      removeDiscoveryFiles();
      closeCurrentData();
      try { server.close(() => resolve()); } catch { resolve(); }
    }),
  };
}

function readVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "package.json"), "utf-8"));
    return pkg.version || "0.0.0";
  } catch {
    return "0.0.0";
  }
}
