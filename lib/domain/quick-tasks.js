// Quick Tasks
// 依赖经 ctx 注入；跨域调用运行时解引用，无循环 import
export function createQuickTasksModule(ctx) {
  const { db, shortId, truncateText } = ctx;
  const createTask = (...a) => ctx.createTask(...a);
  // ===== Quick Tasks（临时任务） =====

  // 状态四态：active（未完成）/ done（已完成）/ converted（已转化）/ archived（已归档）
  const QUICK_TASK_STATUSES = new Set(["active", "done", "converted", "archived"]);
  // 画布便签：默认尺寸与拖拽缩放下限
  const QUICK_NOTE_W = 340;
  const QUICK_NOTE_H = 260;
  const QUICK_NOTE_MIN_W = 220;
  const QUICK_NOTE_MIN_H = 160;
  // 便签颜色：空值表示跟随状态默认色（未完成黄 / 已完成绿）
  const QUICK_TASK_COLORS = new Set(["yellow", "green", "pink", "purple", "blue"]);

  function normalizeQuickColor(v) {
    if (v === undefined) return undefined;
    const s = String(v ?? "").trim();
    if (!s) return null;
    if (!QUICK_TASK_COLORS.has(s)) throw new Error("无效的便签颜色");
    return s;
  }
  const QUICK_HTML_TAGS = new Set([
    "b", "strong", "i", "em", "u", "s", "strike", "del",
    "br", "p", "div", "ol", "ul", "li",
  ]);

  function quickFinite(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function escapeQuickHtmlAttr(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  /** 便签富文本白名单清理：仅保留基本格式、列表与图片，过滤脚本/事件/外链样式 */
  function sanitizeQuickHtml(html) {
    let s = String(html ?? "");
    if (!s) return "";
    s = s.replace(/<(script|style|iframe|object|embed|template)[^>]*>[\s\S]*?<\/\1>/gi, "");
    s = s.replace(/<(script|style|iframe|object|embed|template)[^>]*\/?>/gi, "");
    s = s.replace(/<\/?([a-zA-Z0-9]+)([^>]*)>/g, (_m, tagRaw, attrs, offset, full) => {
      const tag = String(tagRaw || "").toLowerCase();
      const isClose = full[offset + 1] === "/";
      if (tag === "img") {
        if (isClose) return "";
        const srcMatch = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs || "");
        const src = (srcMatch && (srcMatch[1] ?? srcMatch[2] ?? srcMatch[3])) || "";
        if (!/^(data:image\/(png|jpe?g|gif|webp);base64,|https?:\/\/)/i.test(src)) return "";
        const altMatch = /\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs || "");
        const alt = altMatch ? (altMatch[1] ?? altMatch[2] ?? altMatch[3] ?? "") : "";
        return `<img src="${escapeQuickHtmlAttr(src)}"${alt ? ` alt="${escapeQuickHtmlAttr(alt)}"` : ""}>`;
      }
      if (!QUICK_HTML_TAGS.has(tag)) return "";
      if (tag === "br") return "<br>";
      return isClose ? `</${tag}>` : `<${tag}>`;
    });
    return s.trim();
  }

  /** 富文本转纯文本（content 字段保留纯文本，供 FTS/搜索/转正式任务名称使用） */
  function quickHtmlToPlain(html) {
    let s = String(html ?? "");
    s = s.replace(/<img[^>]*>/gi, "[图片]");
    s = s.replace(/<br\s*\/?>/gi, "\n");
    s = s.replace(/<\/(p|div|li|h[1-6])>/gi, "\n");
    s = s.replace(/<[^>]+>/g, "");
    s = s.replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;/gi, "'");
    return s.replace(/\n{3,}/g, "\n\n").trim();
  }

  function nextQuickZ() {
    const r = db.prepare("SELECT MAX(z_index) AS z FROM quick_tasks").get();
    return (Number(r?.z) || 0) + 1;
  }

  function quickLayoutPatch(data, cur) {
    const x = data.x === undefined ? quickFinite(cur?.x, 40) : quickFinite(data.x, cur?.x ?? 40);
    const y = data.y === undefined ? quickFinite(cur?.y, 40) : quickFinite(data.y, cur?.y ?? 40);
    const wRaw = data.width === undefined ? quickFinite(cur?.width, QUICK_NOTE_W) : quickFinite(data.width, cur?.width ?? QUICK_NOTE_W);
    const hRaw = data.height === undefined ? quickFinite(cur?.height, QUICK_NOTE_H) : quickFinite(data.height, cur?.height ?? QUICK_NOTE_H);
    const z = data.zIndex === undefined ? quickFinite(cur?.z_index, 0) : quickFinite(data.zIndex, cur?.z_index ?? 0);
    return {
      x, y,
      width: Math.max(QUICK_NOTE_MIN_W, wRaw),
      height: Math.max(QUICK_NOTE_MIN_H, hRaw),
      z_index: Math.round(z),
    };
  }

  function quickNow() {
    return new Date().toISOString();
  }

  function quickRow(r) {
    return {
      id: r.id,
      content: r.content,
      contentHtml: r.content_html || "",
      status: r.status,
      x: quickFinite(r.x, 40),
      y: quickFinite(r.y, 40),
      width: Math.max(QUICK_NOTE_MIN_W, quickFinite(r.width, QUICK_NOTE_W)),
      height: Math.max(QUICK_NOTE_MIN_H, quickFinite(r.height, QUICK_NOTE_H)),
      zIndex: quickFinite(r.z_index, 0),
      color: r.color || "",
      doneAt: r.done_at || null,
      archivedAt: r.archived_at || null,
      convertedTaskId: r.converted_task_id || null,
      convertedProject: r.converted_project || null,
      convertedProjectId: r.converted_project_id || null,
      createdAt: r.created_at,
    };
  }

  function getQuickTaskRow(id) {
    const row = db.prepare("SELECT * FROM quick_tasks WHERE id = ?").get(id);
    if (!row) throw new Error(`临时任务 ${id} 不存在`);
    return row;
  }

  /**
   * 同步临时任务 FTS 条目（实时维护，不依赖项目脏标记）
   * row 传 null 表示删除条目
   */
  function syncQuickTaskFts(row) {
    if (!row) return;
    const entryId = `quick-task|${row.id}`;
    const oldRows = db.prepare("SELECT rowid FROM fts_entries WHERE entry_id = ?").all(entryId);
    const del = db.prepare("DELETE FROM fts_entries WHERE rowid = ?");
    for (const r of oldRows) del.run(r.rowid);
    db.prepare(
      "INSERT INTO fts_entries (entry_id, project_id, type, ref_id, title, body) VALUES (?, '', 'quick-task', ?, ?, ?)"
    ).run(entryId, row.id, truncateText(row.content, 80), row.content);
  }

  function removeQuickTaskFts(id) {
    const oldRows = db.prepare("SELECT rowid FROM fts_entries WHERE entry_id = ?").all(`quick-task|${id}`);
    const del = db.prepare("DELETE FROM fts_entries WHERE rowid = ?");
    for (const r of oldRows) del.run(r.rowid);
  }

  /**
   * 主列表：active + done + converted 全量（不分页，前端拆未完成/已完成折叠区）
   */
  function listQuickTasks() {
    const rows = db.prepare(
      "SELECT * FROM quick_tasks WHERE status != 'archived' ORDER BY created_at ASC"
    ).all();
    return rows.map(quickRow);
  }

  function createQuickTask(data = {}) {
    const safe = data && typeof data === "object" ? data : {};
    const html = safe.contentHtml !== undefined ? sanitizeQuickHtml(safe.contentHtml) : "";
    let content = safe.content !== undefined ? String(safe.content ?? "").trim() : "";
    if (safe.content === undefined && html) content = quickHtmlToPlain(html);
    const layout = quickLayoutPatch(safe, null);
    const color = normalizeQuickColor(safe.color) ?? null;
    const task = {
      id: shortId(),
      content,
      content_html: html || null,
      status: "active",
      x: layout.x,
      y: layout.y,
      width: layout.width,
      height: layout.height,
      z_index: safe.zIndex === undefined ? nextQuickZ() : layout.z_index,
      color,
      created_at: quickNow(),
    };
    db.prepare(
      "INSERT INTO quick_tasks (id, content, content_html, status, x, y, width, height, z_index, color, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(task.id, task.content, task.content_html, task.status, task.x, task.y, task.width, task.height, task.z_index, task.color, task.created_at);
    syncQuickTaskFts(task);
    return quickRow(task);
  }

  /**
   * 更新：编辑内容 / 完成 / 退回（双向）
   * - action=complete：active → done（记 done_at）
   * - action=reopen：done → active（清 done_at）；converted 已在正式侧产生任务记录，不可退回
   */
  function updateQuickTask(id, data = {}) {
    const cur = getQuickTaskRow(id);
    const safe = data && typeof data === "object" ? data : {};
    const sets = [];
    const vals = [];
    if (safe.content !== undefined) {
      // 允许空白内容（新建空白便签 / 清空保存）
      const content = String(safe.content ?? "").trim();
      sets.push("content = ?");
      vals.push(content);
      if (safe.contentHtml === undefined) {
        // 纯文本更新（工具/旧接口）：清空富文本，避免展示旧 HTML
        sets.push("content_html = ?");
        vals.push(null);
      }
    }
    if (safe.contentHtml !== undefined) {
      const html = sanitizeQuickHtml(safe.contentHtml);
      sets.push("content_html = ?");
      vals.push(html || null);
      if (safe.content === undefined) {
        sets.push("content = ?");
        vals.push(quickHtmlToPlain(html));
      }
    }
    if (safe.color !== undefined) {
      sets.push("color = ?");
      vals.push(normalizeQuickColor(safe.color));
    }
    const hasLayout = ["x", "y", "width", "height", "zIndex"].some((k) => safe[k] !== undefined);
    if (hasLayout) {
      const layout = quickLayoutPatch(safe, cur);
      sets.push("x = ?", "y = ?", "width = ?", "height = ?", "z_index = ?");
      vals.push(layout.x, layout.y, layout.width, layout.height, layout.z_index);
    }
    if (safe.action === "complete") {
      if (cur.status !== "active") throw new Error("仅未完成任务可标记完成");
      // 完成/撤销时清除自定义颜色，恢复跟随状态默认色
      sets.push("status = ?", "done_at = ?", "color = NULL");
      vals.push("done", quickNow());
    } else if (safe.action === "reopen") {
      if (cur.status === "converted") throw new Error("已转化的任务不可退回，请到目标项目处理");
      if (cur.status !== "done") throw new Error("仅已完成任务可退回");
      sets.push("status = ?", "done_at = NULL", "color = NULL");
      vals.push("active");
    }
    if (sets.length) {
      vals.push(id);
      db.prepare(`UPDATE quick_tasks SET ${sets.join(", ")} WHERE id = ?`).run(...vals);
    }
    syncQuickTaskFts(getQuickTaskRow(id));
    return quickRow(getQuickTaskRow(id));
  }

  /**
   * 删除：active/done/converted/archived 均允许；仅删除便签本身，已转化的正式任务不受影响
   */
  function deleteQuickTask(id) {
    getQuickTaskRow(id);
    db.prepare("DELETE FROM quick_tasks WHERE id = ?").run(id);
    removeQuickTaskFts(id);
    return true;
  }

  /**
   * 撤回删除：用删除前快照原样恢复（保留 id、状态、位置尺寸层级与时间字段）
   */
  function restoreQuickTask(data = {}) {
    const safe = data && typeof data === "object" ? data : {};
    const id = String(safe.id || "").trim();
    if (!id) throw new Error("缺少临时任务 ID");
    if (db.prepare("SELECT 1 FROM quick_tasks WHERE id = ?").get(id)) {
      throw new Error(`临时任务 ${id} 已存在，无法撤回删除`);
    }
    const html = safe.contentHtml ? sanitizeQuickHtml(safe.contentHtml) : "";
    let content = safe.content !== undefined ? String(safe.content ?? "").trim() : "";
    if (safe.content === undefined && html) content = quickHtmlToPlain(html);
    const layout = quickLayoutPatch(safe, null);
    const status = QUICK_TASK_STATUSES.has(safe.status) ? safe.status : "active";
    const color = normalizeQuickColor(safe.color) ?? null;
    const task = {
      id,
      content,
      content_html: html || null,
      status,
      x: layout.x,
      y: layout.y,
      width: layout.width,
      height: layout.height,
      z_index: layout.z_index,
      color,
      done_at: safe.doneAt || null,
      archived_at: safe.archivedAt || null,
      converted_task_id: safe.convertedTaskId || null,
      converted_project: safe.convertedProject || null,
      converted_project_id: safe.convertedProjectId || null,
      created_at: safe.createdAt || quickNow(),
    };
    db.prepare(
      `INSERT INTO quick_tasks
        (id, content, content_html, status, x, y, width, height, z_index, color, done_at, archived_at, converted_task_id, converted_project, converted_project_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      task.id, task.content, task.content_html, task.status, task.x, task.y, task.width, task.height, task.z_index, task.color,
      task.done_at, task.archived_at, task.converted_task_id, task.converted_project, task.converted_project_id, task.created_at
    );
    syncQuickTaskFts(task);
    return quickRow(task);
  }

  function archiveQuickTask(id) {
    const cur = getQuickTaskRow(id);
    if (cur.status !== "done" && cur.status !== "converted") {
      throw new Error("仅已完成/已转化任务可归档");
    }
    db.prepare("UPDATE quick_tasks SET status = 'archived', archived_at = ? WHERE id = ?").run(quickNow(), id);
    return quickRow(getQuickTaskRow(id));
  }

  /**
   * 撤销归档：归档态恢复到已完成（曾转正的恢复为已转正，保留正式任务关联）
   */
  function unarchiveQuickTask(id) {
    const cur = getQuickTaskRow(id);
    if (cur.status !== "archived") throw new Error("仅已归档任务可撤销归档");
    const target = cur.converted_task_id ? "converted" : "done";
    db.prepare("UPDATE quick_tasks SET status = ?, archived_at = NULL WHERE id = ?").run(target, id);
    syncQuickTaskFts(getQuickTaskRow(id));
    return quickRow(getQuickTaskRow(id));
  }

  /**
   * 批量归档：ids 指定 或 all=true 归档全部 done/converted
   */
  function archiveQuickTasks(params) {
    const now = quickNow();
    let ids = [];
    if (params.all) {
      ids = db.prepare(
        "SELECT id FROM quick_tasks WHERE status IN ('done', 'converted')"
      ).all().map((r) => r.id);
    } else if (Array.isArray(params.ids) && params.ids.length) {
      ids = params.ids;
    } else {
      throw new Error("请指定 ids 或 all=true");
    }
    const upd = db.prepare(
      "UPDATE quick_tasks SET status = 'archived', archived_at = ? WHERE id = ? AND status IN ('done', 'converted')"
    );
    const tx = db.transaction(() => {
      for (const id of ids) {
        upd.run(now, id);
        syncQuickTaskFts(getQuickTaskRow(id));
      }
    });
    tx();
    return { archived: ids.length };
  }

  /**
   * 归档列表：后端分页 + 内容 LIKE 模糊搜索
   */
  function listArchivedQuickTasks(params) {
    const page = Math.max(1, Number(params.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(params.pageSize) || 20));
    const keyword = String(params.keyword || "").trim();
    const where = keyword ? "WHERE status = 'archived' AND content LIKE ?" : "WHERE status = 'archived'";
    const like = `%${keyword}%`;
    const total = keyword
      ? db.prepare(`SELECT COUNT(*) AS n FROM quick_tasks ${where}`).get(like).n
      : db.prepare(`SELECT COUNT(*) AS n FROM quick_tasks ${where}`).get().n;
    const rows = db.prepare(
      `SELECT * FROM quick_tasks ${where} ORDER BY archived_at DESC LIMIT ? OFFSET ?`
    ).all(...(keyword ? [like] : []), pageSize, (page - 1) * pageSize);
    return { total, page, pageSize, items: rows.map(quickRow) };
  }

  /**
   * 删除归档数据：单条 或 全部（均仅限 archived）
   */
  function deleteArchivedQuickTasks(params) {
    if (params.all) {
      const rows = db.prepare("SELECT id FROM quick_tasks WHERE status = 'archived'").all();
      const n = db.prepare("DELETE FROM quick_tasks WHERE status = 'archived'").run().changes;
      for (const r of rows) removeQuickTaskFts(r.id);
      return { deleted: n, notFound: [] };
    }
    const id = params.id;
    if (!id) throw new Error("请指定 id 或 all=true");
    const cur = db.prepare("SELECT status FROM quick_tasks WHERE id = ?").get(id);
    if (!cur) return { deleted: 0, notFound: [id] };
    if (cur.status !== "archived") throw new Error("仅归档数据可删除");
    db.prepare("DELETE FROM quick_tasks WHERE id = ?").run(id);
    removeQuickTaskFts(id);
    return { deleted: 1, notFound: [] };
  }

  /**
   * 转正式任务：事务内「目标项目建任务 + 回写转化去向」，任一步失败整体回滚
   * - 仅 active/done 可转化；archived 不可
   * - 优先级默认 P3；名称默认用临时任务内容
   */
  function convertQuickTask(id, params) {
    const cur = getQuickTaskRow(id);
    if (cur.status === "archived") throw new Error("已归档任务不可转化");
    if (cur.status === "converted") throw new Error("该任务已转化过");
    const projectId = String(params.projectId || "").trim();
    if (!projectId) throw new Error("请选择目标项目");
    const projExists = db.prepare("SELECT id, name FROM projects WHERE id = ?").get(projectId);
    if (!projExists) throw new Error(`项目 ${projectId} 不存在`);
    const name = String(params.name || "").trim() || cur.content;
    if (!name) throw new Error("任务名称不能为空");
    const priority = String(params.priority || "P3").trim();
    if (!/^P[0-5]$/.test(priority)) throw new Error("优先级格式应为 P0-P5");

    let taskId = null;
    const tx = db.transaction(() => {
      const task = createTask(projectId, { name, priority });
      taskId = task.id;
      db.prepare(
        "UPDATE quick_tasks SET status = 'converted', done_at = COALESCE(done_at, ?), converted_task_id = ?, converted_project = ?, converted_project_id = ? WHERE id = ?"
      ).run(quickNow(), taskId, projExists.name, projectId, id);
    });
    tx();
    syncQuickTaskFts(getQuickTaskRow(id));
    return { quickTask: quickRow(getQuickTaskRow(id)), taskId };
  }

 // ===== 批量操作（范式对齐 tasks 模块）=====

  /**
   * 批量创建临时任务（事务包裹：任一条失败整体回滚，对齐 createTasks 范式）
   * @param {Array<{content: string}>} items 最多 50 条
   * @returns {Array} 创建后的临时任务对象列表
   */
  function createQuickTasks(items) {
    if (!Array.isArray(items) || items.length === 0) throw new Error("items 不能为空");
    if (items.length > 50) throw new Error("单次最多创建 50 个临时任务");
    for (const [i, it] of items.entries()) {
      if (!it || typeof it !== "object" || Array.isArray(it)) throw new Error(`第 ${i + 1} 个临时任务格式不正确`);
    }
    return db.transaction(() =>
      items.map((it, i) => {
        try {
          return createQuickTask(it);
        } catch (e) {
          throw new Error(`第 ${i + 1} 个临时任务：${e.message}`);
        }
      })
    )();
  }

  /**
   * 批量更新临时任务（逐条独立语义，对齐 updateTasks 范式）
   * 每条走 updateQuickTask 完整校验（完成/退回/编辑 + 状态限制），单条失败不影响其他条
   * @param {Array<{id: string, content?, action?}>} items 最多 50 条
   * @returns {{success: Array<{id:string,content:string,status:string}>, failed: Array<{id:string|null,index:number,error:string}>}}
   */
  function updateQuickTasks(items) {
    if (!Array.isArray(items) || items.length === 0) throw new Error("items 不能为空");
    if (items.length > 50) throw new Error("单次最多更新 50 个临时任务");
    const success = [];
    const failed = [];
    items.forEach((it, i) => {
      const index = i + 1;
      if (!it || !it.id) {
        failed.push({ id: it?.id || null, index, error: "缺少临时任务 ID" });
        return;
      }
      try {
        const updated = updateQuickTask(it.id, it);
        success.push({ id: it.id, content: updated.content, status: updated.status });
      } catch (e) {
        failed.push({ id: it.id, index, error: e.message });
      }
    });
    return { success, failed };
  }

  /**
   * 批量删除临时任务（逐条独立语义；active/done/converted/archived 均可删）
   * @param {string[]} ids 最多 50 个
   * @returns {{success: Array<{id:string}>, failed: Array<{id:string|null,index:number,error:string}>}}
   */
  function deleteQuickTasks(ids) {
    if (!Array.isArray(ids) || ids.length === 0) throw new Error("ids 不能为空");
    if (ids.length > 50) throw new Error("单次最多删除 50 个临时任务");
    const success = [];
    const failed = [];
    ids.forEach((id, i) => {
      const index = i + 1;
      if (!id) {
        failed.push({ id: null, index, error: "缺少临时任务 ID" });
        return;
      }
      try {
        deleteQuickTask(id);
        success.push({ id });
      } catch (e) {
        failed.push({ id, index, error: e.message });
      }
    });
    return { success, failed };
  }

  return {
    quickNow,
    quickRow,
    getQuickTaskRow,
    syncQuickTaskFts,
    removeQuickTaskFts,
    listQuickTasks,
    createQuickTask,
    updateQuickTask,
    deleteQuickTask,
    restoreQuickTask,
    archiveQuickTask,
    unarchiveQuickTask,
    archiveQuickTasks,
    listArchivedQuickTasks,
    deleteArchivedQuickTasks,
    convertQuickTask,
 // 批量
    createQuickTasks,
    updateQuickTasks,
    deleteQuickTasks,
  };
}
