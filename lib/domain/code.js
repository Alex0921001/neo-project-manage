/**
 * 代码管理域模块：代码仓库登记 + 仓库命令 + cmd / powershell 执行 + git 提交树与提交
 *
 * 约定：
 * - code_repos.path 存 path.resolve 归一化后的绝对路径，唯一索引在 lower(path)（Windows 大小写不敏感）
 * - 项目集来自字典内置分类 project_set（dict_items.id），可空
 * - 仓库 ↔ 项目、仓库 ↔ 客户 都是多对多（关联表全量覆盖语义）
 * - 命令执行与 git 读取走本机子进程（桌面端后端），cwd 固定为登记路径，超时 + 输出上限保护
 * - 不提供 MCP 工具
 */
import fs from "node:fs";
import path from "node:path";
import { execFile, spawn } from "node:child_process";

const ALIAS_MAX = 60;
const REMARK_MAX = 500;
const COMMAND_NAME_MAX = 60;
const COMMAND_TEXT_MAX = 5000;
const BATCH_MAX = 50;
const CMD_TIMEOUT_MS = 60000;
const GIT_TIMEOUT_MS = 20000;
const MAX_BUFFER = 1024 * 1024;
const GIT_LOG_LIMIT = 50;

const trim = (v) => String(v ?? "").trim();

/** 子进程输出解码：优先 UTF-8，不是合法 UTF-8 时按 GBK（cmd 默认代码页）兜底 */
function decodeOutput(raw) {
  if (raw == null) return "";
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw));
  if (!buf.length) return "";
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch { /* 非 UTF-8 */ }
  try {
    return new TextDecoder("gbk").decode(buf);
  } catch {
    return buf.toString("utf8");
  }
}

/** 跑一个本机子进程，返回 { code, stdout, stderr, durationMs, timedOut, error } */
function execCapture(file, args, opts = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    execFile(
      file,
      args,
      {
        cwd: opts.cwd,
        windowsHide: true,
        timeout: opts.timeout ?? GIT_TIMEOUT_MS,
        maxBuffer: MAX_BUFFER,
        encoding: "buffer",
      },
      (err, stdout, stderr) => {
        let code = 0;
        if (err) code = typeof err.code === "number" ? err.code : 1;
        resolve({
          code,
          stdout: decodeOutput(stdout),
          stderr: decodeOutput(stderr),
          durationMs: Date.now() - started,
          timedOut: !!(err && err.killed),
          error: err ? err.message || "" : "",
        });
      }
    );
  });
}

function firstLine(s) {
  return String(s || "").trim().split(/\r?\n/)[0] || "";
}

export function createCodeReposModule(ctx) {
  const { db, shortId } = ctx;
  const now = () => new Date().toISOString();

  // ===== 通用 =====

  function getRepoRowOrThrow(id) {
    const row = db.prepare("SELECT * FROM code_repos WHERE id = ?").get(id);
    if (!row) throw new Error("代码仓库不存在");
    return row;
  }

  /** 校验项目集 id：必须存在且属于内置分类 project_set */
  function normalizeProjectSetId(id) {
    const v = trim(id);
    if (!v) return null;
    const row = db.prepare(
      "SELECT i.id FROM dict_items i JOIN dict_categories c ON c.id = i.category_id WHERE i.id = ? AND c.code = 'project_set'"
    ).get(v);
    if (!row) throw new Error("项目集不存在");
    return v;
  }

  /** 过滤出在目标表里真实存在的 id（去重，保持顺序） */
  function filterExistingIds(table, ids) {
    if (!Array.isArray(ids)) return [];
    const list = [...new Set(ids.map((x) => trim(x)).filter(Boolean))];
    const stmt = db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`);
    return list.filter((id) => !!stmt.get(id));
  }

  /** 覆盖写仓库关联表（table: code_repo_projects | code_repo_customers） */
  function replaceRepoLinks(table, col, repoId, targetIds) {
    const clean = [...new Set((Array.isArray(targetIds) ? targetIds : []).map((x) => trim(x)).filter(Boolean))];
    const ins = db.prepare(`INSERT OR IGNORE INTO ${table} (repo_id, ${col}) VALUES (?, ?)`);
    db.transaction(() => {
      db.prepare(`DELETE FROM ${table} WHERE repo_id = ?`).run(repoId);
      for (const id of clean) ins.run(repoId, id);
    })();
  }

  /** 行 → 对外对象（带项目集名、关联项目 / 客户） */
  function rowsToObjects(rows) {
    if (!rows.length) return [];
    const repoIds = rows.map((r) => r.id);
    const ph = repoIds.map(() => "?").join(",");
    const psIds = [...new Set(rows.map((r) => r.project_set_id).filter(Boolean))];
    const psMap = new Map();
    if (psIds.length) {
      const psRows = db.prepare(`SELECT id, name FROM dict_items WHERE id IN (${psIds.map(() => "?").join(",")})`).all(...psIds);
      for (const p of psRows) psMap.set(p.id, p.name);
    }
    const projMap = new Map();
    const projRows = db.prepare(
      `SELECT rp.repo_id, p.id, p.name FROM code_repo_projects rp JOIN projects p ON p.id = rp.project_id WHERE rp.repo_id IN (${ph})`
    ).all(...repoIds);
    for (const r of projRows) {
      if (!projMap.has(r.repo_id)) projMap.set(r.repo_id, []);
      projMap.get(r.repo_id).push({ id: r.id, name: r.name });
    }
    const custMap = new Map();
    const custRows = db.prepare(
      `SELECT rc.repo_id, c.id, c.name FROM code_repo_customers rc JOIN customers c ON c.id = rc.customer_id WHERE rc.repo_id IN (${ph})`
    ).all(...repoIds);
    for (const r of custRows) {
      if (!custMap.has(r.repo_id)) custMap.set(r.repo_id, []);
      custMap.get(r.repo_id).push({ id: r.id, name: r.name });
    }
    return rows.map((r) => ({
      id: r.id,
      alias: r.alias,
      path: r.path,
      projectSetId: r.project_set_id || null,
      projectSetName: r.project_set_id ? (psMap.get(r.project_set_id) || "") : "",
      projects: projMap.get(r.id) || [],
      customers: custMap.get(r.id) || [],
      remark: r.remark || "",
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  // ===== 仓库登记 CRUD =====

  function listCodeRepos() {
    const rows = db.prepare("SELECT * FROM code_repos ORDER BY created_at DESC, id DESC").all();
    return rowsToObjects(rows);
  }

  /**
   * 批量登记（单个 / 多个文件夹共用）。逐条校验：不合法的条目记入 skipped，不打断其余条目。
   * @param {Array<{alias?:string, path:string, projectSetId?:string, projectIds?:string[], customerIds?:string[], remark?:string}>} items
   * @returns {{created: Array, skipped: Array<{path:string, reason:string}>}}
   */
  function createCodeRepos(items) {
    const list = Array.isArray(items) ? items : [];
    if (!list.length) throw new Error("没有要登记的文件夹");
    if (list.length > BATCH_MAX) throw new Error(`单次最多登记 ${BATCH_MAX} 个文件夹`);

    const skipped = [];
    const createdIds = [];
    const insRepo = db.prepare(
      "INSERT INTO code_repos (id, alias, path, project_set_id, remark, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    );
    const dupStmt = db.prepare("SELECT id FROM code_repos WHERE lower(path) = lower(?)");

    db.transaction(() => {
      for (const it of list) {
        const rawPath = trim(it?.path);
        if (!rawPath) {
          skipped.push({ path: "", reason: "缺少目录路径" });
          continue;
        }
        let abs;
        try {
          abs = path.resolve(rawPath);
        } catch {
          skipped.push({ path: rawPath, reason: "路径不合法" });
          continue;
        }
        let st;
        try {
          st = fs.statSync(abs);
        } catch {
          skipped.push({ path: abs, reason: "目录不存在或无法访问" });
          continue;
        }
        if (!st.isDirectory()) {
          skipped.push({ path: abs, reason: "只支持拖入文件夹" });
          continue;
        }
        const alias = trim(it?.alias) || path.basename(abs) || abs;
        if (alias.length > ALIAS_MAX) {
          skipped.push({ path: abs, reason: `别名最多 ${ALIAS_MAX} 个字符` });
          continue;
        }
        const remark = trim(it?.remark);
        if (remark.length > REMARK_MAX) {
          skipped.push({ path: abs, reason: `备注最多 ${REMARK_MAX} 个字符` });
          continue;
        }
        if (dupStmt.get(abs)) {
          skipped.push({ path: abs, reason: "该目录已登记" });
          continue;
        }
        let projectSetId = null;
        try {
          projectSetId = normalizeProjectSetId(it?.projectSetId);
        } catch (e) {
          skipped.push({ path: abs, reason: e.message });
          continue;
        }
        const id = shortId();
        const ts = now();
        insRepo.run(id, alias, abs, projectSetId, remark, ts, ts);
        const projectIds = filterExistingIds("projects", it?.projectIds);
        if (projectIds.length) replaceRepoLinks("code_repo_projects", "project_id", id, projectIds);
        const customerIds = filterExistingIds("customers", it?.customerIds);
        if (customerIds.length) replaceRepoLinks("code_repo_customers", "customer_id", id, customerIds);
        createdIds.push(id);
      }
    })();

    const all = new Map(rowsToObjects(db.prepare("SELECT * FROM code_repos").all()).map((r) => [r.id, r]));
    return { created: createdIds.map((id) => all.get(id)).filter(Boolean), skipped };
  }

  /**
   * 编辑仓库：别名 / 项目集 / 关联项目 / 关联客户 / 备注（路径不可改）
   */
  function updateCodeRepo(id, data = {}) {
    const cur = getRepoRowOrThrow(id);
    let alias = cur.alias;
    if (data.alias !== undefined) {
      alias = trim(data.alias);
      if (!alias) throw new Error("别名不能为空");
      if (alias.length > ALIAS_MAX) throw new Error(`别名最多 ${ALIAS_MAX} 个字符`);
    }
    let remark = cur.remark || "";
    if (data.remark !== undefined) {
      remark = trim(data.remark);
      if (remark.length > REMARK_MAX) throw new Error(`备注最多 ${REMARK_MAX} 个字符`);
    }
    let projectSetId = cur.project_set_id || null;
    if (data.projectSetId !== undefined) projectSetId = normalizeProjectSetId(data.projectSetId);
    db.prepare("UPDATE code_repos SET alias = ?, project_set_id = ?, remark = ?, updated_at = ? WHERE id = ?")
      .run(alias, projectSetId, remark, now(), id);
    if (Array.isArray(data.projectIds)) replaceRepoLinks("code_repo_projects", "project_id", id, filterExistingIds("projects", data.projectIds));
    if (Array.isArray(data.customerIds)) replaceRepoLinks("code_repo_customers", "customer_id", id, filterExistingIds("customers", data.customerIds));
    return rowsToObjects([getRepoRowOrThrow(id)])[0];
  }

  function deleteCodeRepo(id) {
    getRepoRowOrThrow(id);
    db.prepare("DELETE FROM code_repos WHERE id = ?").run(id);
    return true;
  }

  // ===== 仓库命令 CRUD =====

  function commandRowToObject(c) {
    return {
      id: c.id,
      repoId: c.repo_id,
      name: c.name,
      command: c.command,
      remark: c.remark || "",
      createdAt: c.created_at,
      updatedAt: c.updated_at,
    };
  }

  function listCodeCommands(repoId) {
    getRepoRowOrThrow(repoId);
    return db.prepare("SELECT * FROM code_repo_commands WHERE repo_id = ? ORDER BY created_at, id").all(repoId).map(commandRowToObject);
  }

  function assertCommandFields(name, command) {
    const n = trim(name);
    const c = trim(command);
    if (!n) throw new Error("命令名称不能为空");
    if (n.length > COMMAND_NAME_MAX) throw new Error(`命令名称最多 ${COMMAND_NAME_MAX} 个字符`);
    if (!c) throw new Error("命令内容不能为空");
    if (c.length > COMMAND_TEXT_MAX) throw new Error(`命令内容最多 ${COMMAND_TEXT_MAX} 个字符`);
    return { name: n, command: c };
  }

  function addCodeCommand(repoId, data = {}) {
    getRepoRowOrThrow(repoId);
    const { name, command } = assertCommandFields(data.name, data.command);
    const remark = trim(data.remark);
    if (remark.length > REMARK_MAX) throw new Error(`备注最多 ${REMARK_MAX} 个字符`);
    const id = shortId();
    const ts = now();
    db.prepare("INSERT INTO code_repo_commands (id, repo_id, name, command, remark, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(id, repoId, name, command, remark, ts, ts);
    return commandRowToObject(db.prepare("SELECT * FROM code_repo_commands WHERE id = ?").get(id));
  }

  function updateCodeCommand(repoId, commandId, data = {}) {
    const row = db.prepare("SELECT * FROM code_repo_commands WHERE id = ? AND repo_id = ?").get(commandId, repoId);
    if (!row) throw new Error("命令不存在");
    const nextName = data.name !== undefined ? data.name : row.name;
    const nextCommand = data.command !== undefined ? data.command : row.command;
    const { name, command } = assertCommandFields(nextName, nextCommand);
    let remark = row.remark || "";
    if (data.remark !== undefined) {
      remark = trim(data.remark);
      if (remark.length > REMARK_MAX) throw new Error(`备注最多 ${REMARK_MAX} 个字符`);
    }
    db.prepare("UPDATE code_repo_commands SET name = ?, command = ?, remark = ?, updated_at = ? WHERE id = ?")
      .run(name, command, remark, now(), commandId);
    return commandRowToObject(db.prepare("SELECT * FROM code_repo_commands WHERE id = ?").get(commandId));
  }

  function deleteCodeCommand(repoId, commandId) {
    const row = db.prepare("SELECT 1 FROM code_repo_commands WHERE id = ? AND repo_id = ?").get(commandId, repoId);
    if (!row) throw new Error("命令不存在");
    db.prepare("DELETE FROM code_repo_commands WHERE id = ?").run(commandId);
    return true;
  }

  // ===== 命令执行（cmd / powershell） =====

  async function runCodeCommand(repoId, commandId, shell) {
    const repo = getRepoRowOrThrow(repoId);
    const cmd = db.prepare("SELECT * FROM code_repo_commands WHERE id = ? AND repo_id = ?").get(commandId, repoId);
    if (!cmd) throw new Error("命令不存在");
    const sh = trim(shell).toLowerCase();
    if (sh !== "cmd" && sh !== "powershell") throw new Error("执行方式只支持 cmd 或 powershell");
    if (!fs.existsSync(repo.path)) throw new Error("目录不存在或已被移动");

    let r;
    if (sh === "cmd") {
      r = await execCapture("cmd.exe", ["/d", "/s", "/c", cmd.command], { cwd: repo.path, timeout: CMD_TIMEOUT_MS });
    } else {
      r = await execCapture(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; ${cmd.command}`],
        { cwd: repo.path, timeout: CMD_TIMEOUT_MS }
      );
    }
    if (r.code !== 0 && !r.stdout && !r.stderr && r.error) throw new Error(`执行失败：${firstLine(r.error)}`);
    const output = [r.stdout, r.stderr].map((s) => String(s || "")).filter((s) => s !== "").join("\n").trim();
    return {
      exitCode: r.code,
      output,
      durationMs: r.durationMs,
      timedOut: r.timedOut,
      shell: sh,
    };
  }

  // ===== Git：提交树 / 提交 =====

  function isGitDir(abs) {
    try {
      return fs.existsSync(path.join(abs, ".git"));
    } catch {
      return false;
    }
  }

  async function getCodeGitLog(repoId) {
    const repo = getRepoRowOrThrow(repoId);
    const abs = repo.path;
    if (!fs.existsSync(abs) || !isGitDir(abs)) return { isGit: false, commits: [] };
    const r = await execCapture(
      "git",
      ["-C", abs, "log", "--pretty=format:%H%x09%h%x09%an%x09%aI%x09%s", "-n", String(GIT_LOG_LIMIT)],
      { cwd: abs, timeout: GIT_TIMEOUT_MS }
    );
    if (r.code !== 0) {
      const detail = firstLine(r.stderr || r.error) || "读取 git 记录失败";
      // 空仓库（还没有任何提交）不算错误
      if (/does not have any commits|unknown revision/i.test(detail)) return { isGit: true, commits: [] };
      return { isGit: true, commits: [], error: detail };
    }
    const commits = r.stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const parts = line.split("\t");
        return {
          hash: parts[0] || "",
          shortHash: parts[1] || "",
          author: parts[2] || "",
          date: parts[3] || "",
          subject: parts.slice(4).join("\t") || "",
        };
      });
    return { isGit: true, commits };
  }

  async function commitCodeRepo(repoId, message) {
    const repo = getRepoRowOrThrow(repoId);
    const abs = repo.path;
    const msg = trim(message);
    if (!msg) throw new Error("请填写提交信息");
    if (!fs.existsSync(abs)) throw new Error("目录不存在或已被移动");
    if (!isGitDir(abs)) throw new Error("该目录不是 git 仓库");

    const add = await execCapture("git", ["-C", abs, "add", "-A"], { cwd: abs, timeout: GIT_TIMEOUT_MS });
    if (add.code !== 0) throw new Error(`git add 失败：${firstLine(add.stderr || add.error) || "未知错误"}`);

    const r = await execCapture("git", ["-C", abs, "commit", "-m", msg], { cwd: abs, timeout: GIT_TIMEOUT_MS });
    if (r.code !== 0) {
      const detail = [r.stdout, r.stderr].filter(Boolean).join("\n").trim();
      if (/nothing to commit|nothing added to commit|no changes added to commit/i.test(detail)) throw new Error("没有可提交的内容");
      throw new Error(`git commit 失败：${firstLine(detail) || firstLine(r.error) || "未知错误"}`);
    }
    const hashRun = await execCapture("git", ["-C", abs, "rev-parse", "--short", "HEAD"], { cwd: abs, timeout: GIT_TIMEOUT_MS });
    const hash = hashRun.code === 0 ? hashRun.stdout.trim() : "";
    return { hash, output: [r.stdout, r.stderr].filter(Boolean).join("\n").trim() };
  }

  /** git pull：拉取远程更新（无远程 / 无上游时把 git 报错透出） */
  async function gitPullRepo(repoId) {
    const repo = getRepoRowOrThrow(repoId);
    const abs = repo.path;
    if (!fs.existsSync(abs)) throw new Error("目录不存在或已被移动");
    if (!isGitDir(abs)) throw new Error("该目录不是 git 仓库");
    const r = await execCapture("git", ["-C", abs, "pull"], { cwd: abs, timeout: CMD_TIMEOUT_MS });
    const output = [r.stdout, r.stderr].filter(Boolean).join("\n").trim();
    if (r.code !== 0) throw new Error(`拉取失败：${firstLine(r.stderr) || firstLine(r.stdout) || firstLine(r.error) || "未知错误"}`);
    return { output };
  }

  /** git push：推送当前分支到远程 */
  async function gitPushRepo(repoId) {
    const repo = getRepoRowOrThrow(repoId);
    const abs = repo.path;
    if (!fs.existsSync(abs)) throw new Error("目录不存在或已被移动");
    if (!isGitDir(abs)) throw new Error("该目录不是 git 仓库");
    const r = await execCapture("git", ["-C", abs, "push"], { cwd: abs, timeout: CMD_TIMEOUT_MS });
    const output = [r.stdout, r.stderr].filter(Boolean).join("\n").trim();
    if (r.code !== 0) throw new Error(`推送失败：${firstLine(r.stderr) || firstLine(r.stdout) || firstLine(r.error) || "未知错误"}`);
    return { output };
  }

  /** 分支列表：返回 { current, branches: [name...] }；非 git 仓库返回空 */
  async function getCodeGitBranches(repoId) {
    const repo = getRepoRowOrThrow(repoId);
    const abs = repo.path;
    if (!fs.existsSync(abs) || !isGitDir(abs)) return { current: "", branches: [] };
    const cur = await execCapture("git", ["-C", abs, "branch", "--show-current"], { cwd: abs, timeout: GIT_TIMEOUT_MS });
    const list = await execCapture("git", ["-C", abs, "branch", "--list", "--format=%(refname:short)"], { cwd: abs, timeout: GIT_TIMEOUT_MS });
    if (list.code !== 0) {
      const detail = firstLine(list.stderr || list.error) || "读取分支失败";
      return { current: "", branches: [], error: detail };
    }
    const branches = list.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const current = cur.code === 0 ? cur.stdout.trim() : "";
    return { current, branches };
  }

  /** 切换分支：工作区有未提交改动（含未跟踪文件）时阻断 */
  async function switchCodeBranch(repoId, branch) {
    const repo = getRepoRowOrThrow(repoId);
    const abs = repo.path;
    const name = trim(branch);
    if (!name) throw new Error("请选择要切换的分支");
    if (!fs.existsSync(abs)) throw new Error("目录不存在或已被移动");
    if (!isGitDir(abs)) throw new Error("该目录不是 git 仓库");
    // 分支必须真实存在（防任意参数传入）
    const list = await execCapture("git", ["-C", abs, "branch", "--list", "--format=%(refname:short)"], { cwd: abs, timeout: GIT_TIMEOUT_MS });
    const branches = list.code === 0 ? list.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : [];
    if (!branches.includes(name)) throw new Error(`分支「${name}」不存在`);
    // 未提交改动阻断切换
    const st = await execCapture("git", ["-C", abs, "status", "--porcelain"], { cwd: abs, timeout: GIT_TIMEOUT_MS });
    if (st.code === 0 && st.stdout.trim()) throw new Error("当前仓库存在未提交的文件，已阻止切换分支");
    const r = await execCapture("git", ["-C", abs, "checkout", name], { cwd: abs, timeout: GIT_TIMEOUT_MS });
    if (r.code !== 0) {
      throw new Error(`切换分支失败：${firstLine(r.stderr) || firstLine(r.stdout) || firstLine(r.error) || "未知错误"}`);
    }
    return { branch: name, output: [r.stdout, r.stderr].filter(Boolean).join("\n").trim() };
  }

  /** 使用 VS Code 打开目录（依赖 PATH 里的 code 命令） */
  async function openCodeInVscode(repoId) {
    const repo = getRepoRowOrThrow(repoId);
    const abs = repo.path;
    if (!fs.existsSync(abs)) throw new Error("目录不存在或已被移动");
    const which = await execCapture("where", ["code"], { timeout: 5000 });
    if (which.code !== 0) throw new Error("未找到 VS Code（code 命令），请确认已安装并加入 PATH");
    try {
      const child = spawn("code", [abs], { detached: true, stdio: "ignore", shell: true, windowsHide: true });
      child.on("error", () => { /* 异步启动失败只忽略，已在上面校验过命令存在 */ });
      child.unref();
    } catch (e) {
      throw new Error(`打开 VS Code 失败：${e?.message || "未知错误"}`);
    }
    return { opened: true };
  }

  // ===== 仓库 ↔ 项目 / 客户（多对多） =====

  function listRepoLinkRows(table, col, ownerId) {
    return db.prepare(
      `SELECT r.id, r.alias, r.path, r.project_set_id, d.name AS project_set_name
       FROM ${table} l
       JOIN code_repos r ON r.id = l.repo_id
       LEFT JOIN dict_items d ON d.id = r.project_set_id
       WHERE l.${col} = ?
       ORDER BY r.created_at, r.id`
    ).all(ownerId).map((r) => ({
      id: r.id,
      alias: r.alias,
      path: r.path,
      projectSetId: r.project_set_id || null,
      projectSetName: r.project_set_name || null,
    }));
  }

  function setRepoLinks(table, col, ownerId, ownerTable, repoIds) {
    const owner = db.prepare(`SELECT 1 FROM ${ownerTable} WHERE id = ?`).get(ownerId);
    if (!owner) throw new Error(ownerTable === "projects" ? `项目 ${ownerId} 不存在` : `客户 ${ownerId} 不存在`);
    const ids = [...new Set((Array.isArray(repoIds) ? repoIds : []).map((x) => trim(x)).filter(Boolean))];
    const exists = db.prepare("SELECT 1 FROM code_repos WHERE id = ?");
    for (const rid of ids) {
      if (!exists.get(rid)) throw new Error(`代码仓库 ${rid} 不存在`);
    }
    const ins = db.prepare(`INSERT OR IGNORE INTO ${table} (repo_id, ${col}) VALUES (?, ?)`);
    db.transaction(() => {
      db.prepare(`DELETE FROM ${table} WHERE ${col} = ?`).run(ownerId);
      for (const rid of ids) ins.run(rid, ownerId);
    })();
  }

  function listProjectCodeRepos(projectId) {
    return listRepoLinkRows("code_repo_projects", "project_id", projectId);
  }

  function setProjectCodeRepos(projectId, repoIds) {
    setRepoLinks("code_repo_projects", "project_id", projectId, "projects", repoIds);
    return listProjectCodeRepos(projectId);
  }

  function listCustomerCodeRepos(customerId) {
    return listRepoLinkRows("code_repo_customers", "customer_id", customerId);
  }

  function setCustomerCodeRepos(customerId, repoIds) {
    setRepoLinks("code_repo_customers", "customer_id", customerId, "customers", repoIds);
    return listCustomerCodeRepos(customerId);
  }

  return {
    listCodeRepos,
    createCodeRepos,
    updateCodeRepo,
    deleteCodeRepo,
    listCodeCommands,
    addCodeCommand,
    updateCodeCommand,
    deleteCodeCommand,
    runCodeCommand,
    getCodeGitLog,
    commitCodeRepo,
    gitPullRepo,
    gitPushRepo,
    getCodeGitBranches,
    switchCodeBranch,
    openCodeInVscode,
    listProjectCodeRepos,
    setProjectCodeRepos,
    listCustomerCodeRepos,
    setCustomerCodeRepos,
  };
}
