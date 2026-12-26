// 统一评论
// 初始共享经 ctx 解构；跨模块函数经转发箭头运行时解引用，无循环 import
import { anchorQuoteInHtml } from "../quote-anchor.js";

export function createCommentsModule(ctx) {
  const { db, shortId, parseAssignees } = ctx;
  const resolveRowById = (...a) => ctx.resolveRowById(...a);
  const auditText = (...a) => ctx.auditText(...a);
  const logAudit = (...a) => ctx.logAudit(...a);
  const markFtsDirty = (...a) => ctx.markFtsDirty(...a);
  const buildTaskObject = (...a) => ctx.buildTaskObject(...a);
  const insertTaskWithRefs = (...a) => ctx.insertTaskWithRefs(...a);
  const getPlanRowOrThrow = (...a) => ctx.getPlanRowOrThrow(...a);
  const htmlToPlain = (...a) => ctx.htmlToPlain(...a);
 // ===== 统一评论（comments 表：需求/方案共用）=====

  const COMMENT_TARGET_TYPES = ["plan", "requirement"];

  function commentRowToObject(r) {
    return {
      id: r.id,
      targetType: r.target_type,
      targetId: r.target_id,
      content: r.content,
      author: r.author || null,
      createdAt: r.created_at,
      updatedAt: r.updated_at || null,
      edited: !!r.edited,
      quoteText: r.quote_text || null,
      quoteAnchor: r.quote_anchor || null,
    };
  }

  function getComments(projectId, targetType, targetId) {
    const rows = db.prepare(
      "SELECT * FROM comments WHERE project_id = ? AND target_type = ? AND target_id = ? ORDER BY created_at ASC, rowid ASC"
    ).all(projectId, targetType, targetId);
    return rows.map(commentRowToObject);
  }

  /** 项目级评论列表（可选按 targetType 过滤）：Agent 工具 list_comments 用，支持方案/需求评论一表尽览 */
  function listAllComments(projectId, targetType) {
    const rows = targetType
      ? db.prepare("SELECT * FROM comments WHERE project_id = ? AND target_type = ? ORDER BY created_at DESC, id").all(projectId, targetType)
      : db.prepare("SELECT * FROM comments WHERE project_id = ? ORDER BY created_at DESC, id").all(projectId);
    return rows.map(commentRowToObject);
  }

  function addComment(projectId, targetType, targetId, content, quote = null, quoteAnchor = null) {
    if (!COMMENT_TARGET_TYPES.includes(targetType)) {
      throw new Error(`不支持的评论对象类型: ${targetType}（可选 plan / requirement）`);
    }
    // 归属校验（短前缀解析 + 存在性）：方案/需求各自的解析器，顺带取正文用于补锚
    let bodyHtml = null;
    if (targetType === "plan") {
      bodyHtml = getPlanRowOrThrow(projectId, targetId).content;
    } else {
      const req = resolveRowById("requirements", "id", "project_id", projectId, targetId, "需求", (r) => r.name);
      if (!req) throw new Error(`需求 ${targetId} 不存在`);
      targetId = req.id;
      bodyHtml = req.description;
    }
    const t = String(content || "").trim();
    if (!t) throw new Error("评论内容不能为空");
    const comment = {
      id: shortId(), projectId, targetType, targetId, content: t,
      quoteText: quote ? String(quote) : null,
      quoteAnchor: quoteAnchor ? String(quoteAnchor) : null,
      createdAt: new Date().toISOString(),
    };
 // 自动补锚：Agent 只传 quoteText 无 quoteAnchor 时，后台在正文定位并包裹
    // 标注 span，使评论可在前端点击定位。划词场景前端已传 quoteAnchor 且自行包裹正文，跳过。
    // 补锚失败（找不到文字/解析异常）降级为纯文字引用，不影响评论创建。
    let anchoredHtml = null;
    if (comment.quoteText && !comment.quoteAnchor && bodyHtml != null) {
      try {
        const hit = anchorQuoteInHtml(bodyHtml, comment.quoteText, comment.id);
        if (hit) {
          comment.quoteAnchor = JSON.stringify(hit.anchor);
          anchoredHtml = hit.html;
        }
      } catch { /* 补锚异常按降级处理 */ }
    }
    db.prepare(`
      INSERT INTO comments (id, project_id, target_type, target_id, content, author, created_at, quote_text, quote_anchor)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(comment.id, projectId, targetType, targetId, comment.content, null, comment.createdAt, comment.quoteText, comment.quoteAnchor);
    logAudit(projectId, "添加评论", "comment", comment.id, null,
      JSON.stringify({ targetType, targetId, content: auditText(t) }));
    // 正文写入标注（复用划词引用写入口：绕状态冻结/版本快照，审计留「评论引用标注」）
    if (anchoredHtml != null) applyQuoteAnchor(projectId, comment.id, anchoredHtml);
    markFtsDirty(projectId);
    return commentRowToObject(db.prepare("SELECT * FROM comments WHERE id = ?").get(comment.id));
  }

  function updateComment(projectId, commentId, content) {
    const row = db.prepare("SELECT * FROM comments WHERE id = ? AND project_id = ?").get(commentId, projectId);
    if (!row) throw new Error(`评论 ${commentId} 不存在`);
    const t = String(content || "").trim();
    if (!t) throw new Error("评论内容不能为空");
    const now = new Date().toISOString();
    db.prepare("UPDATE comments SET content = ?, updated_at = ?, edited = 1 WHERE id = ?")
      .run(t, now, commentId);
    logAudit(projectId, "编辑评论", "comment", commentId,
      JSON.stringify({ content: auditText(row.content) }),
      JSON.stringify({ content: auditText(t) }));
    markFtsDirty(projectId);
    return commentRowToObject(db.prepare("SELECT * FROM comments WHERE id = ?").get(commentId));
  }

  function deleteComment(projectId, commentId) {
    const row = db.prepare("SELECT * FROM comments WHERE id = ? AND project_id = ?").get(commentId, projectId);
    if (!row) throw new Error(`评论 ${commentId} 不存在`);
    db.prepare("DELETE FROM comments WHERE id = ?").run(commentId);
 // 同步摘除旧表同 id 行（e05fbe69）：旧表保留只读，但已删行必须同步删除，
    // 否则 comments 幂等迁移按 id 判重（NOT EXISTS）会在下次库初始化时把已删评论搬回来（删除复活 bug）
    if (row.target_type === "plan") {
      db.prepare("DELETE FROM plan_comments WHERE id = ?").run(commentId);
    }
    // 删除审计带内容快照，可追溯删了什么
    logAudit(projectId, "删除评论", "comment", commentId,
      JSON.stringify({ targetType: row.target_type, targetId: row.target_id, content: auditText(row.content) }), null);
    markFtsDirty(projectId);
    return true;
  }

  /**
 * 评论引用标注写入（划词引用）：前端包裹好高亮 span 的新 HTML 直接写入正文。
   * 专用于绕过「仅草稿/进行中可编辑内容」的状态冻结——给已采纳方案/已完成需求加引用标注
   * 是评论行为而非内容编辑。仅写入，不校验 diff，不触发版本管理（标注不是内容变更）。
   */
  function applyQuoteAnchor(projectId, commentId, content, cleanup = null) {
    const html = String(content ?? "");
    const row = db.prepare("SELECT * FROM comments WHERE id = ? AND project_id = ?").get(commentId, projectId);
 // 清理模式：评论已删除时，凭前端回传的目标归属校验后写入清理后的正文。
    // 解决「删除带引用评论 → anchor 持久化报评论不存在 → 孤儿高亮残留」问题
    let targetType;
    let targetId;
    if (row) {
      targetType = row.target_type;
      targetId = row.target_id;
      if (!targetType || !targetId) throw new Error("该评论未挂载对象，无法写入引用标注");
    } else if (cleanup && COMMENT_TARGET_TYPES.includes(cleanup.targetType) && cleanup.targetId) {
      targetType = cleanup.targetType;
      targetId = cleanup.targetId;
    } else {
      throw new Error(`评论 ${commentId} 不存在`);
    }
    if (targetType === "plan") {
      const cur = getPlanRowOrThrow(projectId, targetId);
      db.prepare("UPDATE plans SET content = ?, updated_at = ? WHERE id = ? AND project_id = ?")
        .run(html, new Date().toISOString(), cur.id, projectId);
    } else {
      const cur = db.prepare("SELECT id FROM requirements WHERE id = ? AND project_id = ?").get(targetId, projectId);
      if (!cur) throw new Error(`需求 ${targetId} 不存在`);
      db.prepare("UPDATE requirements SET description = ? WHERE id = ? AND project_id = ?")
        .run(html, cur.id, projectId);
    }
    logAudit(projectId, row ? "评论引用标注" : "清理引用标注", "comment", commentId,
      null, JSON.stringify({ targetType, targetId, ...(row ? {} : { cleanup: true }) }));
    markFtsDirty(projectId);
    return true;
  }

  function convertPlanToTask(projectId, planId) {
    const cur = getPlanRowOrThrow(projectId, planId);
    // 仅「已采纳」状态的方案可转任务（拍板后才执行）
    if (cur.status !== "已采纳") throw new Error("仅「已采纳」状态的方案可转为任务");
    if (cur.task_id) {
      const exists = db.prepare("SELECT id FROM tasks WHERE id = ?").get(cur.task_id);
      if (exists) throw new Error("该方案已转为任务，不能重复转换");
    }
    // 任务名 = 方案标题（截断至任务名上限 60 字），描述 = 轻量摘要引用（防方案全量复制导致
    // 数据冗余与旧快照漂移；方案全文通过任务详情的方案关联查看）。摘要 = 固定前缀 + 正文剥标签纯文本前 200 字（供列表预览）
 // planIds=[planId] 让任务创建时即写 task_plans 双向关联
    const excerpt = htmlToPlain(cur.content).slice(0, 200);
    const { task, planIds } = buildTaskObject(projectId, {
      name: cur.title.length > 60 ? `${cur.title.slice(0, 60)}…` : cur.title,
      description: excerpt
        ? `由方案《${cur.title}》转出，详情见关联方案。方案摘要：${excerpt}`
        : `由方案《${cur.title}》转出，详情见关联方案。`,
      priority: "P3",
      planIds: [planId],
    });
    // 三步并入同一事务：INSERT 任务 + INSERT task_plans + UPDATE plans.task_id，任一步失败整体回滚
    db.transaction(() => {
      insertTaskWithRefs(task, [], planIds);
      db.prepare("UPDATE plans SET task_id = ?, updated_at = ? WHERE id = ? AND project_id = ?")
        .run(task.id, new Date().toISOString(), planId, projectId);
    })();
    // 审计：转任务实际创建了任务，保留「创建任务」留痕（与 createTask 同款字段）+「方案转任务」留痕
    logAudit(projectId, "创建任务", "task", task.id, null, JSON.stringify({
      name: task.name,
      done: false,
      assignees: parseAssignees(task.assignees),
      startDate: task.start_date || "",
      endDate: task.end_date || "",
      priority: task.priority,
      isMilestone: !!task.is_milestone,
      parentTaskId: task.parent_task_id || null,
    }));
    logAudit(projectId, "方案转任务", "plan", planId, JSON.stringify({ taskId: task.id, title: cur.title }), null);
    return { planId, taskId: task.id, taskName: task.name };
  }

 // ===== 批量操作（范式对齐 tasks 模块）=====

  /**
   * 同一目标（方案/需求）下批量加评论（事务包裹：任一条失败整体回滚，对齐 createTasks 范式）
   * @param {string} projectId
   * @param {string} targetType plan / requirement
   * @param {string} targetId 目标 ID
   * @param {Array<{content: string, quoteText?, quoteAnchor?}>} items 最多 50 条
   * @returns {Array} 创建后的评论对象列表
   */
  function addComments(projectId, targetType, targetId, items) {
    if (!COMMENT_TARGET_TYPES.includes(targetType)) {
      throw new Error(`不支持的评论对象类型: ${targetType}（可选 plan / requirement）`);
    }
    if (!Array.isArray(items) || items.length === 0) throw new Error("items 不能为空");
    if (items.length > 50) throw new Error("单次最多添加 50 条评论");
    for (const [i, it] of items.entries()) {
      if (!it || !String(it.content || "").trim()) throw new Error(`第 ${i + 1} 条评论内容不能为空`);
    }
    return db.transaction(() =>
      items.map((it, i) => {
        try {
          return addComment(projectId, targetType, targetId, it.content, it.quoteText, it.quoteAnchor);
        } catch (e) {
          throw new Error(`第 ${i + 1} 条评论：${e.message}`);
        }
      })
    )();
  }

  /**
   * 批量编辑评论（逐条独立语义，对齐 updateTasks 范式）
   * @param {Array<{id: string, content: string}>} items 最多 50 条
   * @returns {{success: Array<{id:string}>, failed: Array<{id:string|null,index:number,error:string}>}}
   */
  function updateComments(projectId, items) {
    if (!Array.isArray(items) || items.length === 0) throw new Error("items 不能为空");
    if (items.length > 50) throw new Error("单次最多编辑 50 条评论");
    const success = [];
    const failed = [];
    items.forEach((it, i) => {
      const index = i + 1;
      if (!it || !it.id) {
        failed.push({ id: it?.id || null, index, error: "缺少评论 ID" });
        return;
      }
      try {
        updateComment(projectId, it.id, it.content);
        success.push({ id: it.id });
      } catch (e) {
        failed.push({ id: it.id, index, error: e.message });
      }
    });
    return { success, failed };
  }

  /**
   * 批量删除评论（逐条独立语义；划词引用正文清理仍由前端 applyQuoteAnchor(cleanup) 流程负责）
   * @param {string[]} commentIds 最多 50 个
   * @returns {{success: Array<{id:string}>, failed: Array<{id:string|null,index:number,error:string}>}}
   */
  function deleteComments(projectId, commentIds) {
    if (!Array.isArray(commentIds) || commentIds.length === 0) throw new Error("commentIds 不能为空");
    if (commentIds.length > 50) throw new Error("单次最多删除 50 条评论");
    const success = [];
    const failed = [];
    commentIds.forEach((id, i) => {
      const index = i + 1;
      if (!id) {
        failed.push({ id: null, index, error: "缺少评论 ID" });
        return;
      }
      try {
        deleteComment(projectId, id);
        success.push({ id });
      } catch (e) {
        failed.push({ id, index, error: e.message });
      }
    });
    return { success, failed };
  }

  return {
    commentRowToObject,
    getComments,
    listAllComments,
    addComment,
    updateComment,
    deleteComment,
    applyQuoteAnchor,
    convertPlanToTask,
 // 批量
    addComments,
    updateComments,
    deleteComments,
  };
}
