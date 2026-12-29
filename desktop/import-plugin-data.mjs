import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defaultDataDir, readConfig, writeConfig } from "./config.js";

/**
 * 一次性导入：把现有 Hana 插件数据目录完整复制到桌面版数据目录。
 * 用法：
 *   node desktop/import-plugin-data.mjs [--from <插件数据目录>] [--to <桌面数据目录>] [--force]
 * 默认来源：%HANA_HOME%/app-data/neo-project-manage-v2 或 %USERPROFILE%/.hanako/app-data/neo-project-manage-v2
 * 默认目标：桌面配置中的 dataDir，否则 用户文档/neo-project-manage
 */
const args = process.argv.slice(2);
function argValue(name) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : "";
}
const IGNORED = new Set([".pick", ".scratch", "desktop-service.json"]);
const force = args.includes("--force");

function defaultSourceDir() {
  const candidates = [];
  for (const k of ["HANA_HOME", "HANAKO_HOME"]) {
    if (process.env[k]) candidates.push(path.join(process.env[k], "app-data", "neo-project-manage-v2"));
  }
  candidates.push(path.join(os.homedir(), ".hanako", "app-data", "neo-project-manage-v2"));
  candidates.push(path.join(os.homedir(), ".hanako-dev", "app-data", "neo-project-manage-v2"));
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, "projects.sqlite"))) return c;
  }
  return candidates[0] || "";
}

const from = path.resolve(argValue("--from") || defaultSourceDir());
const cfg = readConfig();
const to = path.resolve(argValue("--to") || cfg.dataDir || defaultDataDir());

console.log("[import] 来源:", from);
console.log("[import] 目标:", to);

if (!fs.existsSync(path.join(from, "projects.sqlite"))) {
  console.error("[import] 来源目录缺少 projects.sqlite，终止");
  process.exit(1);
}

// 目标已有数据：默认拒绝覆盖，--force 时先备份目标目录
if (fs.existsSync(path.join(to, "projects.sqlite"))) {
  if (!force) {
    console.error("[import] 目标目录已有 projects.sqlite。如确认覆盖请加 --force（会先备份原目标目录）");
    process.exit(1);
  }
  const backup = `${to}.backup-${Date.now()}`;
  fs.renameSync(to, backup);
  console.log("[import] 已备份原目标目录:", backup);
}

// 尽量对源库做一次 checkpoint，让数据落在主库文件里（源库仍被 Hana 插件打开时也可执行）
try {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(path.join(from, "projects.sqlite"));
  db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  db.close();
  console.log("[import] 源数据库 WAL checkpoint 完成");
} catch (e) {
  console.warn("[import] 源数据库 checkpoint 跳过:", e?.message || e);
}

fs.mkdirSync(to, { recursive: true });
fs.cpSync(from, to, {
  recursive: true,
  force: true,
  filter: (source) => {
    const base = path.basename(source);
    if (IGNORED.has(base)) return false;
    if (base.endsWith("-wal") || base.endsWith("-shm")) return false;
    return true;
  },
});

// 校验：表行数对比 + 文件数
function countRows(dir) {
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(path.join(dir, "projects.sqlite"), { readOnly: true });
  const tables = ["project_sets", "projects", "tasks", "requirements", "plans", "verifications", "customers", "notes", "comments", "audit_logs"];
  const out = {};
  for (const t of tables) {
    try { out[t] = db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n; } catch { out[t] = "n/a"; }
  }
  db.close();
  return out;
}
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

function countFiles(dir) {
  let files = 0;
  let bytes = 0;
  const walk = (d) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      if (IGNORED.has(ent.name)) continue;
      const full = path.join(d, ent.name);
      if (ent.isDirectory()) walk(full);
      else {
        try { bytes += fs.statSync(full).size; files += 1; } catch { /* ignore */ }
      }
    }
  };
  walk(dir);
  return { files, bytes };
}

const srcRows = countRows(from);
const dstRows = countRows(to);
console.log("[import] 表行数校验:");
let mismatch = false;
for (const k of Object.keys(srcRows)) {
  const same = srcRows[k] === dstRows[k];
  if (!same) mismatch = true;
  console.log(`  ${k}: 来源=${srcRows[k]} 目标=${dstRows[k]} ${same ? "OK" : "不一致"}`);
}
const sf = countFiles(from);
const df = countFiles(to);
console.log(`[import] 文件数: 来源=${sf.files} 目标=${df.files}，总大小: ${(sf.bytes / 1024 / 1024).toFixed(1)} MB -> ${(df.bytes / 1024 / 1024).toFixed(1)} MB`);

// 桌面配置：记录桌面数据目录（如与默认不同）以及插件数据目录（供桌面写入发现文件，插件连桌面用）
const cfgPatch = { pluginDataDir: from };
if (to !== path.resolve(defaultDataDir())) cfgPatch.dataDir = to;
writeConfig(cfgPatch);
console.log("[import] 已写入桌面配置（dataDir / pluginDataDir）");

if (mismatch) {
  console.error("[import] 校验存在不一致，请检查后重试");
  process.exit(1);
}
console.log("[import] 导入完成");
