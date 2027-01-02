/**
 * 知识库文件读写（V3.5.0）
 *
 * 约束：
 * - 知识库根目录由用户选择，位于 v2 App 权限根（安装目录 + app-data）之外
 * - 读文件走宿主 ResourceIO（ctx.hostFs.readBuffer，v1 / 单测回落裸 fs）
 * - 列目录、写文件走 PowerShell 子进程（app/process.spawn 能力，与 pick-file / open-file 同一路子）
 *   Node 权限模型下裸 fs.readdirSync / writeFileSync 对盘外目录会抛 ERR_ACCESS_DENIED
 * - 所有相对路径经 resolveInside 校验，必须落在根目录内
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";

/** 支持展示 / 预览的文件类型 */
export const KB_IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"]);
export const KB_DOCX_EXTS = new Set(["docx", "doc"]);
export const KB_TEXT_EXTS = new Set(["txt"]);
export const KB_JSON_EXTS = new Set(["json"]);
export const KB_MD_EXTS = new Set(["md", "markdown"]);
export const KB_PDF_EXTS = new Set(["pdf"]);
export const KB_HTML_EXTS = new Set(["html", "htm"]);

export const KB_VIEW_EXTS = new Set([
  ...KB_IMAGE_EXTS,
  ...KB_DOCX_EXTS,
  ...KB_TEXT_EXTS,
  ...KB_JSON_EXTS,
  ...KB_MD_EXTS,
  ...KB_PDF_EXTS,
  ...KB_HTML_EXTS,
]);

/** 预览方式：image / pdf / html / md / docx / doc / text / json / null(不支持) */
export function kbKindOfExt(ext) {
  const e = String(ext || "").toLowerCase();
  if (KB_IMAGE_EXTS.has(e)) return "image";
  if (KB_PDF_EXTS.has(e)) return "pdf";
  if (KB_HTML_EXTS.has(e)) return "html";
  if (KB_MD_EXTS.has(e)) return "md";
  if (e === "docx") return "docx";
  if (e === "doc") return "doc";
  if (KB_TEXT_EXTS.has(e)) return "text";
  if (KB_JSON_EXTS.has(e)) return "json";
  return null;
}

export function extOf(name) {
  const e = path.extname(String(name || "")).slice(1).toLowerCase();
  return e;
}

/** 文件是否属于支持展示的类型 */
export function isKbVisibleFile(name) {
  return KB_VIEW_EXTS.has(extOf(name));
}

/** Windows 非法文件名字符 / 保留设备名 */
const ILLEGAL_NAME_RE = /[<>:"/\\|?*\u0000-\u001f]/;
const RESERVED_NAME_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/**
 * 校验知识库里的文件 / 文件夹名（单段，不含路径分隔符）
 * @returns {string} 错误文案；空串表示合法
 */
export function validateEntryName(name) {
  const n = String(name || "");
  if (!n.trim()) return "名称不能为空";
  if (n !== n.trim() || /[. ]$/.test(n)) return "名称不能以空格或点结尾";
  if (ILLEGAL_NAME_RE.test(n)) return "名称不能包含 < > : \" / \\ | ? * 等字符";
  if (n === "." || n === "..") return "名称不合法";
  if (RESERVED_NAME_RE.test(n.split(".")[0])) return "名称是系统保留名";
  if (n.length > 120) return "名称最长 120 个字符";
  return "";
}

/** 归一化根目录（绝对路径；空串表示未配置） */
export function normalizeRootDir(rootDir) {
  const s = String(rootDir || "").trim();
  if (!s) return "";
  return path.resolve(s);
}

/**
 * 把相对路径解析到根目录内。
 * @param {string} rootDir 根目录绝对路径
 * @param {string} relPath 相对路径（可空；"/" 或 "\" 分隔均可）
 * @returns {string|null} 绝对路径；越界 / 不合法返回 null
 */
export function resolveInside(rootDir, relPath) {
  if (!rootDir) return null;
  const root = path.resolve(rootDir);
  const clean = String(relPath == null ? "" : relPath).replace(/\\/g, "/").replace(/^\/+/, "");
  if (clean.split("/").some((seg) => seg === "..")) return null;
  const abs = path.resolve(root, clean ? clean.split("/").join(path.sep) : "");
  const rel = path.relative(root, abs);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return abs;
}

/** 绝对路径 → 相对根目录的 posix 路径（空串=根） */
export function relFromRoot(rootDir, absPath) {
  const rel = path.relative(path.resolve(rootDir), path.resolve(absPath));
  if (!rel || rel.startsWith("..")) return "";
  return rel.split(path.sep).join("/");
}

/** 跑一段 PowerShell（-EncodedCommand，UTF-8 输出），返回 { code, stdout, stderr } */
function runPowerShell(script, env = {}, timeoutMs = 30000) {
  return new Promise((resolve) => {
    const encoded = Buffer.from(script, "utf16le").toString("base64");
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
      {
        env: { ...process.env, ...env },
        encoding: "utf8",
        timeout: timeoutMs,
        maxBuffer: 64 * 1024 * 1024,
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        resolve({
          code: err ? (typeof err.code === "number" ? err.code : 1) : 0,
          stdout: String(stdout || ""),
          stderr: String(stderr || ""),
          error: err ? err.message : "",
        });
      }
    );
  });
}

/**
 * 列目录（PowerShell 子进程）
 * @param {string} rootDir 根目录绝对路径
 * @param {string} relDir 相对根目录的目录（空串=根）
 * @returns {Promise<{ dir: string, parent: string|null, entries: Array<{name,rel,isDir,ext,size,mtime}> }>}
 */
export async function listKbDir(rootDir, relDir = "") {
  const abs = resolveInside(rootDir, relDir);
  if (!abs) throw new Error("路径不合法");
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
    "$dir = $env:HANA_KB_DIR",
    "if (-not (Test-Path -LiteralPath $dir -PathType Container)) { Write-Output '@@NOTFOUND@@'; exit 0 }",
    "$items = Get-ChildItem -LiteralPath $dir -Force",
    "$out = @()",
    "foreach ($it in $items) {",
    "  $out += [pscustomobject]@{",
    "    name = $it.Name",
    "    isDir = [bool]$it.PSIsContainer",
    "    hidden = [bool]($it.Attributes -band ([System.IO.FileAttributes]::Hidden -bor [System.IO.FileAttributes]::System))",
    "    size = if ($it.PSIsContainer) { $null } else { [int64]$it.Length }",
    "    mtime = $it.LastWriteTimeUtc.ToString('yyyy-MM-ddTHH:mm:ssZ')",
    "  }",
    "}",
    "ConvertTo-Json -InputObject @($out) -Compress -Depth 4",
  ].join("\n");
  const r = await runPowerShell(script, { HANA_KB_DIR: abs });
  if (r.code !== 0) {
    const detail = (r.stderr || r.error || "").trim().split(/\r?\n/)[0];
    throw new Error("读取目录失败" + (detail ? "：" + detail : ""));
  }
  const out = r.stdout.trim();
  if (out === "@@NOTFOUND@@") throw new Error("目录不存在或无法访问");
  let arr = [];
  try {
    const j = JSON.parse(out || "[]");
    arr = Array.isArray(j) ? j : [j];
  } catch {
    throw new Error("读取目录失败：返回格式异常");
  }
  const dir = relFromRoot(rootDir, abs);
  const parent = dir ? (dir.includes("/") ? dir.slice(0, dir.lastIndexOf("/")) : "") : null;
  const entries = [];
  for (const it of arr) {
    const name = String(it?.name || "");
    if (!name) continue;
    // 隐藏项过滤：Windows Hidden / System 属性，或名称以点开头（.git / .obsidian 这类跨平台约定的隐藏项）
    if (it?.hidden || name.startsWith(".")) continue;
    const isDir = !!it.isDir;
    const ext = isDir ? "" : extOf(name);
    if (!isDir && !KB_VIEW_EXTS.has(ext)) continue;
    const rel = dir ? `${dir}/${name}` : name;
    entries.push({
      name,
      rel,
      isDir,
      ext,
      kind: isDir ? "folder" : kbKindOfExt(ext),
      size: isDir ? null : (typeof it.size === "number" ? it.size : Number(it.size) || null),
      mtime: typeof it.mtime === "string" ? it.mtime : "",
    });
  }
  // 文件夹居上、文件居下；各自按文件名 locale 升序
  entries.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name, "zh-CN", { numeric: true, sensitivity: "base" });
  });
  return { dir, parent, entries };
}

/**
 * 新建文本文件（md / html）。同名存在时拒绝（不覆盖）。
 * @param {string} rootDir 根目录
 * @param {string} relDir 目标目录（相对根）
 * @param {string} fileName 文件名（含扩展名）
 * @param {string} content 文本内容（UTF-8）
 * @param {string} scratchDir 可写的临时目录（app-data 下），用于传大块内容给 PowerShell
 * @returns {Promise<{ rel: string, abs: string }>}
 */
export async function writeKbFile(rootDir, relDir, fileName, content, scratchDir) {
  const nameErr = validateEntryName(fileName);
  if (nameErr) throw new Error(nameErr);
  const absDir = resolveInside(rootDir, relDir);
  if (!absDir) throw new Error("路径不合法");
  const absFile = resolveInside(rootDir, relDir ? `${relDir}/${fileName}` : fileName);
  if (!absFile) throw new Error("路径不合法");
  const tmpDir = scratchDir || path.join(process.cwd(), ".kb-tmp");
  fs.mkdirSync(tmpDir, { recursive: true });
  const payload = path.join(tmpDir, `kb-create-${randomUUID()}.json`);
  fs.writeFileSync(payload, JSON.stringify({ dir: absDir, name: fileName, content: String(content ?? "") }), "utf-8");
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
    "$p = Get-Content -LiteralPath $env:HANA_KB_PAYLOAD -Raw -Encoding UTF8 | ConvertFrom-Json",
    "$dir = [string]$p.dir",
    "$name = [string]$p.name",
    "if (-not (Test-Path -LiteralPath $dir -PathType Container)) { Write-Output 'NODIR'; exit 3 }",
    "$target = Join-Path -Path $dir -ChildPath $name",
    "if (Test-Path -LiteralPath $target) { Write-Output 'EXISTS'; exit 2 }",
    "[System.IO.File]::WriteAllText($target, [string]$p.content, (New-Object System.Text.UTF8Encoding($false)))",
    "Write-Output 'OK'",
  ].join("\n");
  try {
    const r = await runPowerShell(script, { HANA_KB_PAYLOAD: payload });
    const out = r.stdout.trim();
    if (out === "EXISTS") throw new Error(`同名文件已存在：${fileName}`);
    if (out === "NODIR") throw new Error("目标文件夹不存在");
    if (r.code !== 0 || out !== "OK") {
      const detail = (r.stderr || r.error || "").trim().split(/\r?\n/)[0];
      throw new Error("保存失败" + (detail ? "：" + detail : ""));
    }
  } finally {
    try { fs.rmSync(payload, { force: true }); } catch { /* ignore */ }
  }
  return { rel: relFromRoot(rootDir, absFile), abs: absFile };
}

/**
 * 读文件字节：v2 走宿主 ResourceIO，v1 / 单测回落裸 fs
 * @returns {Promise<Buffer>}
 */
export async function readKbBytes(hostFs, absPath) {
  if (hostFs && typeof hostFs.readBuffer === "function") {
    const r = await hostFs.readBuffer(absPath);
    if (r && r.ok && r.bytes) return r.bytes;
    throw new Error((r && r.error) || "读取文件失败");
  }
  return fs.readFileSync(absPath);
}

/** 只读文本文件（带大小上限），返回 utf8 字符串 */
export async function readKbText(hostFs, absPath, maxBytes = 5 * 1024 * 1024) {
  const buf = await readKbBytes(hostFs, absPath);
  if (buf.length > maxBytes) throw new Error("文件过大，暂不支持文本预览");
  return buf.toString("utf8");
}

/** 扩展名 → MIME 映射（预览返回流用） */
export function mimeOfExt(ext) {
  const e = String(ext || "").toLowerCase();
  const map = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    bmp: "image/bmp",
    svg: "image/svg+xml",
    pdf: "application/pdf",
    html: "text/html; charset=utf-8",
    htm: "text/html; charset=utf-8",
    md: "text/markdown; charset=utf-8",
    markdown: "text/markdown; charset=utf-8",
    txt: "text/plain; charset=utf-8",
    json: "application/json; charset=utf-8",
  };
  return map[e] || "application/octet-stream";
}
