/**
 * 知识库路由：/api/kb/*
 *
 * 根目录由用户选择（系统文件夹选择窗），地址存在 app-data/kb-config.json。
 * 不复制文件：直接读根目录内容（列目录 / 写文件走 PowerShell 子进程，读内容走 hostFs）。
 * 仅展示支持类型：图片、Word(docx/doc)、txt、json、md、pdf、html。
 */
import fs from "node:fs";
import path from "node:path";
import {
  normalizeRootDir,
  resolveInside,
  extOf,
  kbKindOfExt,
  listKbDir,
  writeKbFile,
  readKbBytes,
  readKbText,
  mimeOfExt,
  validateEntryName,
} from "../../lib/kb-io.js";
import { parsePlanFile } from "../../lib/plan-import.js";
import { sanitizeHtml } from "../../lib/sanitize.js";

/** HTML 文本化（卡片首屏预览用）：去脚本样式与标签，解常见实体，压缩空白 */
function htmlToText(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

export function registerKnowledgeRoutes(app, ctx = {}) {
  const dataDir = ctx.dataDir || path.join(process.cwd(), ".kb-data");
  const configPath = path.join(dataDir, "kb-config.json");

  function readConfig() {
    try {
      const raw = fs.readFileSync(configPath, "utf-8");
      const j = JSON.parse(raw);
      return { rootDir: normalizeRootDir(j?.rootDir || "") };
    } catch {
      return { rootDir: "" };
    }
  }

  function writeConfig(rootDir) {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify({ rootDir, updatedAt: new Date().toISOString() }, null, 2), "utf-8");
  }

  function configOut(rootDir) {
    return { rootDir: rootDir || "", name: rootDir ? path.basename(rootDir) : "" };
  }

  function requireRoot() {
    const { rootDir } = readConfig();
    if (!rootDir) throw new Error("尚未设置知识库地址");
    return rootDir;
  }

  // ===== 配置 =====

  app.get("/api/kb/config", (c) => {
    try {
      const { rootDir } = readConfig();
      return c.json({ ok: true, data: configOut(rootDir) });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.post("/api/kb/config", async (c) => {
    try {
      const body = await c.req.json();
      const rootDir = normalizeRootDir(body?.rootDir);
      if (!rootDir) throw new Error("缺少知识库地址");
      // 校验目录可读：列一次根目录，失败即拒绝保存
      await listKbDir(rootDir, "");
      writeConfig(rootDir);
      return c.json({ ok: true, data: configOut(rootDir) });
    } catch (e) {
      return c.json({ ok: false, error: e.message || "设置知识库地址失败" }, 400);
    }
  });

  // ===== 列目录 =====

  app.get("/api/kb/list", async (c) => {
    try {
      const rootDir = requireRoot();
      const dirRel = c.req.query("dir") || "";
      const r = await listKbDir(rootDir, dirRel);
      return c.json({
        ok: true,
        data: {
          ...configOut(rootDir),
          dir: r.dir,
          parent: r.parent,
          entries: r.entries,
        },
      });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  // ===== 卡片内容预览（列表卡片上的首屏缩略） =====

  app.get("/api/kb/preview", async (c) => {
    try {
      const rootDir = requireRoot();
      const rel = c.req.query("path") || "";
      const abs = resolveInside(rootDir, rel);
      if (!abs) throw new Error("路径不合法");
      const name = path.basename(abs);
      const ext = extOf(name);
      const kind = kbKindOfExt(ext);
      if (!kind) throw new Error("该类型不支持预览");
      // 图片 / PDF / 旧版 doc 不出文字缩略：前端直接用缩略图或图标
      if (kind === "image" || kind === "pdf" || kind === "doc") {
        return c.json({ ok: true, data: { kind } });
      }
      const bytes = await readKbBytes(ctx.hostFs, abs);
      if (bytes.length > 2 * 1024 * 1024) return c.json({ ok: true, data: { kind, tooLarge: true } });
      if (kind === "md" || kind === "docx") {
        const parsed = parsePlanFile(name, bytes);
        return c.json({ ok: true, data: { kind, html: sanitizeHtml(parsed.content) } });
      }
      let text = bytes.toString("utf8");
      if (kind === "json") {
        try { text = JSON.stringify(JSON.parse(text), null, 2); } catch { /* 非法 JSON 原文展示 */ }
      } else if (kind === "html") {
        text = htmlToText(text);
      }
      text = text.replace(/\s+/g, " ").trim().slice(0, 400);
      return c.json({ ok: true, data: { kind, text } });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  // ===== 读内容（文本 / md 渲染 / docx 解析） =====

  app.get("/api/kb/read", async (c) => {
    try {
      const rootDir = requireRoot();
      const rel = c.req.query("path") || "";
      const abs = resolveInside(rootDir, rel);
      if (!abs) throw new Error("路径不合法");
      const name = path.basename(abs);
      const ext = extOf(name);
      const kind = kbKindOfExt(ext);
      const base = { name, ext, kind };

      if (kind === "doc") {
        return c.json({ ok: true, data: { ...base, unsupported: true, message: "旧版 .doc 文件暂不支持内嵌预览，请用「打开文件」查看" } });
      }
      if (!kind) throw new Error("该类型不支持预览");
      if (kind === "image" || kind === "pdf") {
        // 原始流走 /api/kb/raw
        return c.json({ ok: true, data: { ...base, raw: true } });
      }

      const bytes = await readKbBytes(ctx.hostFs, abs);
      if (kind === "md" || kind === "docx") {
        if (bytes.length > 5 * 1024 * 1024) throw new Error("文件超过 5MB，暂不支持预览");
        const parsed = parsePlanFile(name, bytes);
        return c.json({ ok: true, data: { ...base, html: sanitizeHtml(parsed.content) } });
      }
      if (kind === "text" || kind === "json" || kind === "html") {
        if (bytes.length > 5 * 1024 * 1024) throw new Error("文件过大，暂不支持预览");
        let text = bytes.toString("utf8");
        if (kind === "json") {
          try { text = JSON.stringify(JSON.parse(text), null, 2); } catch { /* 非法 JSON 原文展示 */ }
        }
        return c.json({ ok: true, data: { ...base, text } });
      }
      throw new Error("该类型不支持预览");
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  // ===== 原始文件流（图片 / PDF） =====

  app.get("/api/kb/raw", async (c) => {
    try {
      const rootDir = requireRoot();
      const rel = c.req.query("path") || "";
      const abs = resolveInside(rootDir, rel);
      if (!abs) return c.json({ ok: false, error: "路径不合法" }, 400);
      const ext = extOf(abs);
      const bytes = await readKbBytes(ctx.hostFs, abs);
      return c.body(bytes, 200, {
        "Content-Type": mimeOfExt(ext),
        "Cache-Control": "no-store",
      });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  // ===== 新建知识点（md / html 文件，直接写进当前目录） =====

  app.post("/api/kb/create", async (c) => {
    try {
      const rootDir = requireRoot();
      const body = await c.req.json();
      const type = body?.type === "html" ? "html" : "md";
      let title = String(body?.name ?? "").trim();
      if (!title) throw new Error("标题不能为空");
      // 标题若已带 .md / .html / .htm 后缀，先去掉再统一补，避免出现 xxx.md.md
      for (const suffix of [".md", ".html", ".htm"]) {
        if (title.toLowerCase().endsWith(suffix)) {
          title = title.slice(0, -suffix.length).trim();
          break;
        }
      }
      if (!title) throw new Error("标题不能为空");
      const fileName = `${title}.${type}`;
      const nameErr = validateEntryName(fileName);
      if (nameErr) throw new Error(nameErr);
      const dirRel = String(body?.dir ?? "");
      const content = String(body?.content ?? "");
      const scratchDir = path.join(dataDir, ".kb-tmp");
      const saved = await writeKbFile(rootDir, dirRel, fileName, content, scratchDir);
      return c.json({ ok: true, data: { rel: saved.rel, name: fileName } });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });
}
