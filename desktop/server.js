import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import registerPluginUiRoutes from "../routes/ui.js";
import { createHostFs } from "../lib/host-fs.js";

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

function setCorsHeaders(c, origin) {
  c.header("Access-Control-Allow-Origin", origin);
  c.header("Vary", "Origin");
  c.header("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  c.header("Access-Control-Allow-Headers", "Content-Type, X-Neo-Desktop-Token, X-Request-Id");
  c.header("Access-Control-Max-Age", "600");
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
  const dataDir = opts.dataDir;
  fs.mkdirSync(dataDir, { recursive: true });
  const token = opts.token || crypto.randomBytes(24).toString("hex");
  const uiDir = resolveUiDir(opts.uiDir);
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

  app.get("/api/desktop/ping", (c) => c.json({
    ok: true,
    data: {
      app: "neo-project-manage-desktop",
      version: readVersion(),
      dataDir,
      pid: process.pid,
    },
  }));

  const log = {
    debug: (...args) => console.debug("[desktop]", ...args),
    info: (...args) => console.log("[desktop]", ...args),
    warn: (...args) => console.warn("[desktop]", ...args),
    error: (...args) => console.error("[desktop]", ...args),
  };
  const ctx = {
    dataDir,
    log,
    pluginId: "neo-project-manage-desktop",
    pluginKey: "desktop",
    hostFs: createHostFs(null),
  };

  // 复用现有全部业务路由（含 /api/* 与 /page）
  registerPluginUiRoutes(app, ctx);

  // 静态 UI（根路径）
  app.get("*", (c) => {
    const method = c.req.method;
    if (method !== "GET" && method !== "HEAD") return c.json({ ok: false, error: "not found" }, 404);
    if (!uiDir) return c.text("UI build not found. Run: node desktop/build-ui.mjs", 500);
    let rel = decodeURIComponent(c.req.path || "/");
    if (rel === "/" || rel === "") rel = "/index.html";
    const filePath = path.resolve(uiDir, "." + rel);
    const inside = filePath === path.resolve(uiDir) || filePath.startsWith(path.resolve(uiDir) + path.sep);
    if (!inside || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      // 非静态资源回首页，交给前端路由
      if (!rel.startsWith("/assets/") && !path.extname(rel)) {
        const idx = path.join(uiDir, "index.html");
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

  let server;
  const port = await new Promise((resolve, reject) => {
    try {
      server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: opts.port ?? 0 }, (info) => {
        resolve(info.port);
      });
      server.on("error", reject);
    } catch (e) {
      reject(e);
    }
  });
  const url = `http://127.0.0.1:${port}`;
  return {
    server,
    port,
    token,
    dataDir,
    uiDir,
    url,
    close: () => new Promise((resolve) => {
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
