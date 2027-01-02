import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { exec, execFile, execSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createDataAccess } from "../lib/data.js";
import { registerProjectSetsRoutes } from "./modules/project-sets.js";
import { registerDictsRoutes } from "./modules/dicts.js";
import { registerTransferRoutes } from "./modules/transfer.js";
import { existsSafe } from "../lib/safe-fs.js";
import { registerProjectsRoutes } from "./modules/projects.js";
import { registerTasksRoutes } from "./modules/tasks.js";
import { registerAnnotationsRoutes } from "./modules/annotations.js";
import { registerFilesRoutes } from "./modules/files.js";
import { registerNotesRoutes } from "./modules/notes.js";
import { registerQuickTasksRoutes } from "./modules/quick-tasks.js";
import { registerUploadRoutes } from "./modules/upload.js";
import { registerCalendarRoutes } from "./modules/calendar.js";
import { registerMembersRoutes } from "./modules/members.js";
import { registerAuditRoutes } from "./modules/audit.js";
import { registerPlansRoutes } from "./modules/plans.js";
import { registerCommentsRoutes } from "./modules/comments.js";
import { registerVersionsRoutes } from "./modules/versions.js";
import { registerVerificationsRoutes } from "./modules/verifications.js";
import { registerRequirementsRoutes } from "./modules/requirements.js";
import { registerMessagesRoutes } from "./modules/messages.js";
import { registerSearchRoutes } from "./modules/search.js";
import { registerSettingsRoutes } from "./modules/settings.js";
import { registerCustomersRoutes } from "./modules/customers.js";
import { registerCodeRoutes } from "./modules/code.js";
import { registerKnowledgeRoutes } from "./modules/knowledge.js";

const __dirname_ui = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.join(__dirname_ui, "..");

// 启动时读取 manifest，缓存版本号（plugin 加载后版本不再变）
let CACHED_MANIFEST = null;
try {
  const raw = fs.readFileSync(path.join(PLUGIN_ROOT, "manifest.json"), "utf-8");
  CACHED_MANIFEST = JSON.parse(raw);
} catch (e) {
  CACHED_MANIFEST = { version: "unknown", name: "项目管理" };
}

// routes 模块首次被调用时的加载时间（reload 会更新）
let ROUTES_LOADED_AT = null;

// v2 打包布局把前端产物放在 ui/assets；v1 旧布局在 frontend/dist/assets。
// 两者都试，避免 /page 内联资源取不到目录而 500。
const ASSETS_DIR = (() => {
  const candidates = [
    path.join(path.dirname(fileURLToPath(import.meta.url)), "../ui/assets"),
    path.join(path.dirname(fileURLToPath(import.meta.url)), "../frontend/dist/assets"),
  ];
  for (const dir of candidates) {
    try { if (fs.existsSync(dir)) return dir; } catch { /* 忽略，试下一个 */ }
  }
  return candidates[candidates.length - 1];
})();
const ICONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../icons");

// dev 槽位（plugins-dev 目录）强制 DEBUG：前端产物每次请求重新读，改代码刷新即生效，无需重启
// 正式版（plugins 目录）保持生产模式：cachedJs 首次读后常驻内存，走 hash 不可变缓存
const IS_DEV_SLOT = path.dirname(fileURLToPath(import.meta.url)).includes("plugins-dev");
const DEBUG = IS_DEV_SLOT || process.env.NODE_ENV === "development" || String(process.env.NEO_PM_DEBUG || "").toLowerCase() === "true";

let cachedJs = null;
let cachedCss = null;
let cachedJsMtime = 0;
let cachedCssMtime = 0;

/**
 * 读取 Vite 构建产物并缓存（内联到 HTML，不依赖静态路由 — P0-2 真问题修复）
 * 显式匹配 ^index-.*\.(js|css)$：即使产物目录混入其他文件也不取错
 * 非 DEBUG 也按 mtime 失效：重新构建后刷新页面即生效，无需重启 Hana（迭代友好）
 */
function loadAssets() {
  const assets = fs.readdirSync(ASSETS_DIR);
  const jsFile = assets.find((f) => /^index-.*\.js$/.test(f));
  const cssFile = assets.find((f) => /^index-.*\.css$/.test(f));
  const jsPath = jsFile ? path.join(ASSETS_DIR, jsFile) : null;
  const cssPath = cssFile ? path.join(ASSETS_DIR, cssFile) : null;
  let jsMtime = 0;
  let cssMtime = 0;
  try {
    if (jsPath) jsMtime = fs.statSync(jsPath).mtimeMs;
    if (cssPath) cssMtime = fs.statSync(cssPath).mtimeMs;
  } catch (e) { /* 文件暂不可读则走重建 */ }
  if (!DEBUG && cachedJs && cachedCss && cachedJsMtime === jsMtime && cachedCssMtime === cssMtime) return;
  if (jsPath) { cachedJs = fs.readFileSync(jsPath, "utf-8"); cachedJsMtime = jsMtime; }
  if (cssPath) { cachedCss = fs.readFileSync(cssPath, "utf-8"); cachedCssMtime = cssMtime; }
}

function buildHtml(pluginId, hanaCss, theme) {
  loadAssets();

  const themeAttr = theme && theme !== "inherit" ? ` data-hana-theme="${escapeAttr(theme)}"` : "";
  const hanaLink = hanaCss ? `<link id="hana-theme-css" rel="stylesheet" href="${escapeAttr(hanaCss)}">` : "";

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>项目管理</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&family=Noto+Sans+SC:wght@400;500;600;700&display=swap" rel="stylesheet">
${hanaLink}
<style>${cachedCss || ""}</style>

</head>
<body${themeAttr}>
<div id="app"></div>
<script>(function(){window.parent.postMessage({source:"hana-plugin",type:"ready"},"*")})();</script>
<script type="module">${cachedJs || ""}</script>
</body>
</html>`;
}

export default function registerPluginUiRoutes(app, ctx) {
  const data = createDataAccess(ctx.dataDir);
  ROUTES_LOADED_AT = new Date().toISOString();
  ctx.log.warn("[ui] data ready, registerTasksRoutes type:", typeof registerTasksRoutes);

  if (DEBUG) {
    app.use("*", async (c, next) => {
      const start = Date.now();
      await next();
      const url = new URL(c.req.url);
      // 过滤页面与静态资源，避免日志被刷屏
      if (url.pathname === "/page" || url.pathname.startsWith("/icons/")) return;
      ctx.log.info(`[api] ${c.req.method} ${url.pathname}${url.search} -> ${c.res.status} ${Date.now() - start}ms`);
    });
  }

  // ===== Page Shell =====
  app.get("/page", (c) => {
    const hanaCss = c.req.query("hana-css") || "";
    const theme = c.req.query("hana-theme") || "inherit";
    // JS/CSS 全部内联进 HTML，必须禁缓存：否则 WebView 缓存旧 HTML = 旧代码，
 // 无论 dist 怎么更新用户都拿不到新版（验收期实锢问题）
    c.header("Cache-Control", "no-store, no-cache, must-revalidate");
    return c.html(buildHtml(ctx.pluginId, hanaCss, theme));
  });

  // ===== Static Icons =====
  app.get("/icons/:file", (c) => {
    const filePath = path.join(ICONS_DIR, c.req.param("file"));
    if (!fs.existsSync(filePath)) return c.json({ ok: false, error: "not found" }, 404);
    const ext = path.extname(filePath).slice(1);
    const mime = { png: "image/png" }[ext] || "application/octet-stream";
    return c.body(fs.readFileSync(filePath), 200, { "Content-Type": mime, "Cache-Control": "max-age=31536000" });
  });

 // ===== Static Frontend Assets（兼容：JS/CSS 内联进 HTML，不注册静态路由）=====

  // ===== Domain API（按职责分模块注册） =====
  registerProjectSetsRoutes(app, data);
  registerDictsRoutes(app, data);
  registerTransferRoutes(app, data);
  registerProjectsRoutes(app, data);
  registerTasksRoutes(app, data);
  registerAnnotationsRoutes(app, data);
  registerFilesRoutes(app, data);
  registerNotesRoutes(app, data);
  registerQuickTasksRoutes(app, data);
  registerUploadRoutes(app, data, ctx);
  registerCalendarRoutes(app, data);
  registerMembersRoutes(app, data);
  registerAuditRoutes(app, data);
  registerPlansRoutes(app, data);
 // 统一评论（需求/方案共用）
  registerCommentsRoutes(app, data);
 // 版本管理（需求/方案共用）
  registerVersionsRoutes(app, data);
 // 验证模块
  registerVerificationsRoutes(app, data);
  registerRequirementsRoutes(app, data);
 // 消息中心）+ 全文检索）注册链末尾挂载
  registerMessagesRoutes(app, data);
  registerSearchRoutes(app, data);
  // 通用设置（项目状态分组配置）
  registerSettingsRoutes(app, data);
  // 客户管理（客户 CRUD / 文件登记 / 备注 / 项目关联）
  registerCustomersRoutes(app, data, ctx);
  // 代码管理（代码仓库登记 / 命令执行 / git / 项目·客户关联）
  registerCodeRoutes(app, data);
  // 知识库（根目录配置 / 列目录 / 预览读取 / 原始流 / 新建知识点）
  registerKnowledgeRoutes(app, ctx);

 // 首次启动后台建 FTS 全量索引（非阻塞；已完成则空跑，脏标记不触发）
  setTimeout(() => {
    try {
      const r = data.ensureFtsReady();
      if (r.rebuilt) ctx.log.info("[fts] 全量索引构建完成（后台）");
    } catch (e) {
      ctx.log.warn(`[fts] 全量索引构建失败: ${e.message}`);
    }
  }, 0);

  // ===== Desktop 服务发现 / 自动拉起（插件模式：桌面端启动后写入 app-data/desktop-service.json） =====
  let desktopSpawnPromise = null;
  const isPidAlive = (pid) => {
    if (!pid) return false;
    try { process.kill(pid, 0); return true; } catch { return false; }
  };
  const readDesktopDiscovery = () => {
    try {
      const f = path.join(ctx.dataDir, "desktop-service.json");
      if (!fs.existsSync(f)) return null;
      const info = JSON.parse(fs.readFileSync(f, "utf-8"));
      if (!info?.url || !info?.token) return null;
      if (info.pid && !isPidAlive(info.pid)) return null;
      return info;
    } catch { return null; }
  };
  async function ensureDesktopService() {
    const existing = readDesktopDiscovery();
    if (existing) return existing;
    if (desktopSpawnPromise) return desktopSpawnPromise;
    const p = (async () => {
      try {
        const pointerFile = path.join(ctx.dataDir, "desktop-app.json");
        if (!fs.existsSync(pointerFile)) return null;
        const pointer = JSON.parse(fs.readFileSync(pointerFile, "utf-8"));
        const exePath = pointer?.exePath;
        if (!exePath || !fs.existsSync(exePath)) return null;
        // 无窗口启动桌面本地服务（--server），不打开窗口
        const child = spawn(exePath, ["--server"], {
          detached: true,
          stdio: "ignore",
          windowsHide: true,
        });
        child.on("error", () => { /* 下面轮询超时后返回 null */ });
        child.unref();
        for (let i = 0; i < 40; i += 1) {
          await new Promise((r) => setTimeout(r, 300));
          const info = readDesktopDiscovery();
          if (info) return info;
        }
        return null;
      } catch (e) {
        ctx.log?.warn?.(`[desktop] 自动启动桌面服务失败: ${e.message}`);
        return null;
      }
    })();
    desktopSpawnPromise = p;
    try { return await p; } finally { desktopSpawnPromise = null; }
  }

  app.get("/api/desktop-endpoint", async (c) => {
    if (ctx.pluginKey === "desktop") return c.json({ ok: false, error: "当前运行在桌面端" }, 404);
    const info = await ensureDesktopService();
    if (!info) return c.json({ ok: false, error: "未检测到桌面服务，且未能自动启动桌面版" }, 404);
    return c.json({
      ok: true,
      data: { url: info.url, token: info.token, pid: info.pid || null, updatedAt: info.updatedAt || null },
    });
  });

  // ===== Version（前端角标使用）=====
  app.get("/api/version", (c) => {
    return c.json({
      ok: true,
      data: {
        version: CACHED_MANIFEST.version,
        name: CACHED_MANIFEST.name,
        source: ctx.pluginKey?.startsWith("dev:") ? "dev" : "community",
        loadedAt: ROUTES_LOADED_AT,
        pluginId: ctx.pluginId,
      },
    });
  });

 // ===== 功能速查：运行时读 docs/capabilities.md，内容更新无需重新构建 =====
  const capabilitiesFile = path.join(PLUGIN_ROOT, "docs", "capabilities.md");
  app.get("/api/capabilities", (c) => {
    try {
      const markdown = fs.readFileSync(capabilitiesFile, "utf-8");
      return c.json({ ok: true, data: { markdown, version: CACHED_MANIFEST.version } });
    } catch (e) {
      ctx.log.warn(`[capabilities] 读取失败: ${e.message}`);
      return c.json({ ok: false, error: "capabilities.md 读取失败" }, 500);
    }
  });

  // ===== Debug（仅保留 pick-file / open-file 桌面能力）=====

  // ===== Windows 文件选取 / 打开 =====
  // 异步两步走：start 立即返回 id，result 轮询结果。
  // 原因：AppHost 路由经 RPC 转发默认 30s 超时（宿主 Xt=3e4），同步 execSync 等用户在系统弹窗里选文件容易超时被中断，
  // 表现为点了「登记文件」没反应 / 没登记上。改成短请求后，选多久都不受 RPC 超时影响。
  const PICK_TTL_MS = 5 * 60 * 1000;
  const PICK_CANCELED = "__HANA_CANCELED__";
  const PICK_ERROR_PREFIX = "__HANA_ERROR__:";
  const pickDir = path.join(ctx.dataDir || path.join(PLUGIN_ROOT, ".pick-tmp"), ".pick");
  const pickPathOf = (id) => path.join(pickDir, `pick-${id}.txt`);
  const isPickId = (id) => /^[a-f0-9]{16,40}$/.test(String(id || ""));

  function cleanupStalePickFiles() {
    try {
      for (const f of fs.readdirSync(pickDir)) {
        const fp = path.join(pickDir, f);
        try {
          if (Date.now() - fs.statSync(fp).mtimeMs > PICK_TTL_MS) fs.rmSync(fp, { force: true });
        } catch { /* 单个清理失败不影响主流程 */ }
      }
    } catch { /* 目录不存在等忽略 */ }
  }

  /**
   * 启动系统选择窗（kind: "file" | "folder"）→ 返回 id，结果稍后轮询 result 接口读取。
   * 文件与文件夹共用同一套两步协议与输出文件格式（每行一个路径）。
   */
  function spawnPicker(kind) {
    fs.mkdirSync(pickDir, { recursive: true });
    cleanupStalePickFiles();
    const id = randomUUID().replace(/-/g, "");
    const outFile = pickPathOf(id);
    const outLiteral = outFile.replace(/'/g, "''");
    const dialogLines = kind === "folder"
      ? [
          `  $f = New-Object System.Windows.Forms.FolderBrowserDialog`,
          `  $f.Description = '选择知识库根目录'`,
          `  $f.ShowNewFolderButton = $true`,
          `  $r = $f.ShowDialog($owner)`,
          `  $owner.Close()`,
          `  if ($r -eq [System.Windows.Forms.DialogResult]::OK -and $f.SelectedPath) {`,
          `    $content = $f.SelectedPath`,
          `  }`,
        ]
      : [
          `  $f = New-Object System.Windows.Forms.OpenFileDialog`,
          `  $f.Multiselect = $true`,
          `  $f.Filter = '所有文件 (*.*)|*.*'`,
          `  $r = $f.ShowDialog($owner)`,
          `  $owner.Close()`,
          `  if ($r -eq [System.Windows.Forms.DialogResult]::OK -and $f.FileNames -and $f.FileNames.Length -gt 0) {`,
          `    $content = (@($f.FileNames) -join [Environment]::NewLine)`,
          `  }`,
        ];
    // 用一个屏幕外置顶的不可见 Form 作为 owner：确保弹窗在前台，不被 Hana 窗口盖住
    const script = [
      `$out = '${outLiteral}'`,
      `$enc = New-Object System.Text.UTF8Encoding($false)`,
      `$content = '${PICK_CANCELED}'`,
      `try {`,
      `  Add-Type -AssemblyName System.Windows.Forms`,
      `  Add-Type -AssemblyName System.Drawing`,
      `  $owner = New-Object System.Windows.Forms.Form`,
      `  $owner.TopMost = $true`,
      `  $owner.ShowInTaskbar = $false`,
      `  $owner.FormBorderStyle = 'None'`,
      `  $owner.StartPosition = 'Manual'`,
      `  $owner.Location = New-Object System.Drawing.Point(-3000, -3000)`,
      `  $owner.Size = New-Object System.Drawing.Size(1, 1)`,
      `  $owner.Show()`,
      ...dialogLines,
      `} catch {`,
      `  $content = '${PICK_ERROR_PREFIX}' + $_.Exception.Message`,
      `}`,
      `[System.IO.File]::WriteAllText($out, $content, $enc)`,
    ].join("\n");
    const encoded = Buffer.from(script, "utf16le").toString("base64");
    const child = spawn(
      "powershell.exe",
      ["-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
      { stdio: "ignore", windowsHide: false }
    );
    // 实测：detached:true 时 PowerShell 静默退出不写文件（弹窗也不出）；不能加 detached
    child.on("error", (err) => {
      try {
        fs.writeFileSync(outFile, PICK_ERROR_PREFIX + (err?.message || "spawn failed"), "utf-8");
      } catch { /* 写不入则前端等到超时 */ }
    });
    // PowerShell 异常退出且没来得及写结果：补写错误，避免前端轮询到超时无提示
    child.on("exit", (code) => {
      if (code === 0) return;
      try {
        if (!fs.existsSync(outFile)) fs.writeFileSync(outFile, PICK_ERROR_PREFIX + `PowerShell 退出码 ${code}`, "utf-8");
      } catch { /* ignore */ }
    });
    child.unref();
    return id;
  }

  /** 读取选择窗结果（文件 / 文件夹通用）；noun 用于提示文案 */
  function readPickerResult(c, noun) {
    try {
      const id = c.req.query("id") || "";
      if (!isPickId(id)) return c.json({ ok: false, error: "参数不合法" }, 400);
      const fp = pickPathOf(id);
      if (!fs.existsSync(fp)) return c.json({ ok: true, pending: true });
      const raw = fs.readFileSync(fp, "utf-8");
      try { fs.rmSync(fp, { force: true }); } catch { /* 读取后删除失败不影响结果 */ }
      if (raw === PICK_CANCELED) return c.json({ ok: false, error: `未选择${noun}` });
      if (raw.startsWith(PICK_ERROR_PREFIX)) {
        return c.json({ ok: false, error: `选择${noun}失败: ` + raw.slice(PICK_ERROR_PREFIX.length) });
      }
      const paths = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      if (paths.length === 0) return c.json({ ok: false, error: `未选择${noun}` });
      return c.json({ ok: true, paths });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  }

  app.get("/api/pick-file/start", (c) => {
    try {
      return c.json({ ok: true, id: spawnPicker("file") });
    } catch (e) {
      return c.json({ ok: false, error: "打开文件选择窗口失败: " + e.message }, 400);
    }
  });

  app.get("/api/pick-folder/start", (c) => {
    try {
      return c.json({ ok: true, id: spawnPicker("folder") });
    } catch (e) {
      return c.json({ ok: false, error: "打开文件夹选择窗口失败: " + e.message }, 400);
    }
  });

  app.get("/api/pick-file/result", (c) => readPickerResult(c, "文件"));
  app.get("/api/pick-folder/result", (c) => readPickerResult(c, "文件夹"));

  // 旧同步入口：保留兼容旧版前端（新前端走 start + result）
  app.get("/api/pick-file", (c) => {
    try {
      const result = execSync(
        `[Console]::OutputEncoding = [Text.Encoding]::UTF8;` +
        `$OutputEncoding = [Text.Encoding]::UTF8;` +
        `Add-Type -AssemblyName System.Windows.Forms;` +
        `$f = New-Object System.Windows.Forms.OpenFileDialog;` +
        `$f.Multiselect = $true;` +
        `$f.Filter = "所有文件 (*.*)|*.*";` +
        `$f.ShowDialog() | Out-Null;` +
        `if ($f.FileNames) { $f.FileNames | ForEach-Object { [Console]::WriteLine($_) } }`,
        { shell: "powershell.exe", encoding: "utf-8", timeout: 60000 }
      );
      const raw = result.trim();
      const paths = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      if (paths.length === 0) return c.json({ ok: false, error: "未选择文件" });
      return c.json({ ok: true, paths });
    } catch (e) {
      return c.json({ ok: false, error: "选择文件失败: " + e.message }, 400);
    }
  });

  app.get("/api/open-file", async (c) => {
    try {
      const filePath = c.req.query("path");
      if (!filePath) return c.json({ ok: false, error: "缺少 path 参数" });
      // 仅在「确定不存在」时报错；v2 下工作区路径无权判定（existsSafe 返回 null）时放行，
      // 交给 Start-Process 自己报错，避免把「读不到」误判成「文件已被移动」
      if (existsSafe(filePath) === false) return c.json({ ok: false, error: "文件不存在或已被移动" });
      // P1-2：execFile + 参数数组（不经 cmd shell），-FilePath 字面路径 + 单引号转义
 // 注意：Windows PowerShell 5.1 的 Start-Process 没有 -LiteralPath（PS7.3+ 才有），必须用 -FilePath；
      // 路径中的 & 等字符不会被当作命令，恶意注入的单引号被 '' 转义为字面量；-ErrorAction Stop 让失败可捕获
      const psCmd = `Start-Process -FilePath '${String(filePath).replace(/'/g, "''")}' -ErrorAction Stop`;
      const result = await new Promise((resolve) => {
        execFile("powershell.exe", ["-NoProfile", "-Command", psCmd], (err, _stdout, stderr) => {
          if (err) {
            const detail = String(stderr || err.message || "").trim().split(/\r?\n/)[0];
            ctx.log.warn(`[open-file] 打开失败: ${err.message}`);
            resolve({ ok: false, error: `打开失败：${detail || err.message}` });
          } else {
            resolve({ ok: true });
          }
        });
      });
      return c.json(result);
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  // 打开文件所在文件夹（资源管理器定位选中该文件）：explorer /select, 路径
  app.get("/api/open-folder", (c) => {
    try {
      const filePath = c.req.query("path");
      if (!filePath) return c.json({ ok: false, error: "缺少 path 参数" });
      // 同 open-file：只有确定不存在才拦，无权判定时放行
      if (existsSafe(filePath) === false) return c.json({ ok: false, error: "文件不存在或已被移动" });
      // dir=1：直接打开该目录本身（知识库文件夹卡片右键「打开文件夹」）
      if (c.req.query("dir") === "1") {
        execFile("explorer.exe", [filePath], (err) => {
          if (err) ctx.log.warn(`[open-folder] 打开目录失败: ${err.message}`);
        });
        return c.json({ ok: true });
      }
      // windowsVerbatimArguments：参数原样传递；explorer 的 /select, 路径需自带引号，
      // 含空格路径不加引号会被 explorer 截断，回退打开默认位置（如「文档」）
      execFile("explorer.exe", [`/select,"${filePath}"`], { windowsVerbatimArguments: true }, (err) => {
        if (err) ctx.log.warn(`[open-folder] 打开失败: ${err.message}`);
      });
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  return data;
}

function escapeAttr(value) {
  return String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}