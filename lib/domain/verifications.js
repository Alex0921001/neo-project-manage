// 验证模块
// 初始共享经 ctx 解构；跨模块函数经转发箭头运行时解引用，无循环 import
export function createVerificationsModule(ctx) {
  const { db, shortId, escapeLike } = ctx;
  const resolveRowById = (...a) => ctx.resolveRowById(...a);
  const auditText = (...a) => ctx.auditText(...a);
  const logAudit = (...a) => ctx.logAudit(...a);
  const markFtsDirty = (...a) => ctx.markFtsDirty(...a);
 // ===== 验证模块（重构：验证卡（名称/关联任务/备注）+ 卡内验证项清单）=====

  function verificationRowToObject(r) {
    let taskIds = [];
    let planIds = [];
    try { taskIds = JSON.parse(r.task_ids || "[]"); } catch { taskIds = []; }
    try { planIds = JSON.parse(r.plan_ids || "[]"); } catch { planIds = []; }
    return {
      id: r.id,
      projectId: r.project_id,
      name: r.name,
      note: r.note || "",
      taskIds,
      planIds,
      createdAt: r.created_at,
      updatedAt: r.updated_at || null,
    };
  }

  /** 卡片进度 + 关联任务/方案名（列表/详情共用） */
  function verificationWithMeta(r) {
    const v = verificationRowToObject(r);
    const agg = db.prepare("SELECT COUNT(*) AS total, COALESCE(SUM(status), 0) AS done FROM verification_items WHERE verification_id = ?").get(r.id);
    v.progress = { total: agg.total || 0, done: agg.done || 0 };
    v.taskNames = v.taskIds
      .map((tid) => db.prepare("SELECT id, name, done FROM tasks WHERE id = ?").get(tid))
      .filter(Boolean)
      .map((t) => ({ id: t.id, name: t.name, done: !!t.done }));
    v.planNames = v.planIds
      .map((pid) => db.prepare("SELECT id, title, status FROM plans WHERE id = ?").get(pid))
      .filter(Boolean)
      .map((pl) => ({ id: pl.id, name: pl.title, status: pl.status }));
    return v;
  }

  function listVerifications(projectId, opts = {}) {
    const page = Number.isInteger(opts.page) && opts.page >= 1 ? opts.page : 1;
    const pageSize = Number.isInteger(opts.pageSize) && opts.pageSize >= 1 ? Math.min(opts.pageSize, 100) : 20;
    const conds = ["project_id = ?"];
    const args = [projectId];
    if (opts.keyword) {
      // keyword 支持按 id 精确匹配（完全等于 id 或 id 前缀，前端搜索框粘 id 可直接命中）
      const kw = escapeLike(opts.keyword);
      conds.push("(name LIKE ? ESCAPE '\\' OR note LIKE ? ESCAPE '\\' OR id = ? OR id LIKE ? ESCAPE '\\')");
      args.push(`%${kw}%`, `%${kw}%`, opts.keyword, `${kw}%`);
    }
    // 筛选：关联任务/方案（JSON 数组 LIKE 匹配）
    if (opts.taskId) { conds.push("task_ids LIKE ?"); args.push(`%"${opts.taskId}"%`); }
    if (opts.planId) { conds.push("plan_ids LIKE ?"); args.push(`%"${opts.planId}"%`); }
    const where = conds.join(" AND ");
    const total = db.prepare(`SELECT COUNT(*) c FROM verifications WHERE ${where}`).get(...args).c;
    const rows = opts.all === true
      ? db.prepare(`SELECT * FROM verifications WHERE ${where} ORDER BY created_at DESC, id DESC`).all(...args)
      : db.prepare(`SELECT * FROM verifications WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
        .all(...args, pageSize, (page - 1) * pageSize);
    return {
      total: opts.all === true ? rows.length : total,
      page: opts.all === true ? 1 : page,
      pageSize: opts.all === true ? rows.length : pageSize,
      items: rows.map(verificationWithMeta),
    };
  }

  function getVerificationRowOrThrow(projectId, id) {
    const row = db.prepare("SELECT * FROM verifications WHERE id = ? AND project_id = ?").get(id, projectId);
    if (!row) throw new Error(`验证 ${id} 不存在`);
    return row;
  }

 /** 全局按 ID/唯一短前缀查验证卡（无需 projectId）：对齐 get_plan / get_task 查询体系 */
  function getVerificationGlobal(id) {
    const row = resolveRowById("verifications", "id", "project_id", null, id, "验证", (r) => r.name);
    if (!row) return null;
    const meta = verificationWithMeta(row);
    const proj = db.prepare("SELECT name FROM projects WHERE id = ?").get(row.project_id);
    return { ...meta, projectId: row.project_id, projectName: proj?.name || "" };
  }

  function normalizeVerificationTaskIds(projectId, taskIds) {
    const ids = Array.isArray(taskIds) ? [...new Set(taskIds)] : [];
    for (const tid of ids) {
      const exists = db.prepare("SELECT 1 FROM tasks WHERE id = ? AND project_id = ?").get(tid, projectId);
      if (!exists) throw new Error(`任务 ${tid} 不存在`);
    }
    return ids;
  }

  function normalizeVerificationPlanIds(projectId, planIds) {
    const ids = Array.isArray(planIds) ? [...new Set(planIds)] : [];
    for (const pid of ids) {
      const exists = db.prepare("SELECT 1 FROM plans WHERE id = ? AND project_id = ?").get(pid, projectId);
      if (!exists) throw new Error(`方案 ${pid} 不存在`);
    }
    return ids;
  }

  function createVerification(projectId, data = {}) {
    const name = String(data.name || "").trim();
    if (!name) throw new Error("验证名称不能为空");
    if (!db.prepare("SELECT id FROM projects WHERE id = ?").get(projectId)) throw new Error(`项目 ${projectId} 不存在`);
    const taskIds = normalizeVerificationTaskIds(projectId, data.taskIds);
    const planIds = normalizeVerificationPlanIds(projectId, data.planIds);
    const now = new Date().toISOString();
    const id = shortId();
    db.prepare("INSERT INTO verifications (id, project_id, name, note, task_ids, plan_ids, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)")
      .run(id, projectId, name, String(data.note || "").trim(), JSON.stringify(taskIds), JSON.stringify(planIds), now, now);
    logAudit(projectId, "创建验证", "verification", id, null, JSON.stringify({ name }));
    markFtsDirty(projectId);
    return verificationWithMeta(db.prepare("SELECT * FROM verifications WHERE id = ?").get(id));
  }

  function updateVerification(projectId, id, data = {}) {
    const row = getVerificationRowOrThrow(projectId, id);
    const name = data.name !== undefined ? String(data.name).trim() : row.name;
    if (!name) throw new Error("验证名称不能为空");
    const note = data.note !== undefined ? String(data.note).trim() : row.note;
    const cur = verificationRowToObject(row);
    const taskIds = data.taskIds !== undefined ? normalizeVerificationTaskIds(projectId, data.taskIds) : cur.taskIds;
    const planIds = data.planIds !== undefined ? normalizeVerificationPlanIds(projectId, data.planIds) : cur.planIds;
    db.prepare("UPDATE verifications SET name = ?, note = ?, task_ids = ?, plan_ids = ?, updated_at = ? WHERE id = ?")
      .run(name, note, JSON.stringify(taskIds), JSON.stringify(planIds), new Date().toISOString(), id);
    logAudit(projectId, "编辑验证", "verification", id, JSON.stringify({ name: row.name }), JSON.stringify({ name }));
    markFtsDirty(projectId);
    return verificationWithMeta(db.prepare("SELECT * FROM verifications WHERE id = ?").get(id));
  }

  function deleteVerification(projectId, id) {
    const row = getVerificationRowOrThrow(projectId, id);
    db.prepare("DELETE FROM verifications WHERE id = ?").run(id); // items 由外键级联
    logAudit(projectId, "删除验证", "verification", id, JSON.stringify({ name: row.name }), null);
    markFtsDirty(projectId);
    return true;
  }

  function verificationItemRowToObject(r) {
    let evidence = null;
    if (r.evidence) {
      try {
        const v = JSON.parse(r.evidence);
        if (v && typeof v === "object") evidence = v;
      } catch { evidence = null; } // 坏 JSON 不抛出，按无证据展示
    }
    return {
      id: r.id,
      verificationId: r.verification_id,
      category: r.category || "",
      content: r.content,
      note: r.note || "",
      comment: r.comment || "",
      kind: r.kind || "human",
      instruction: r.instruction || "",
      evidence,
      status: !!r.status,
      checkedAt: r.checked_at || null,
      checkedBy: r.checked_by || null,
      createdAt: r.created_at,
    };
  }

  function listVerificationItems(projectId, verificationId) {
    getVerificationRowOrThrow(projectId, verificationId);
    const rows = db.prepare("SELECT * FROM verification_items WHERE verification_id = ? ORDER BY created_at ASC, id").all(verificationId);
    return { total: rows.length, items: rows.map(verificationItemRowToObject) };
  }

  function createVerificationItem(projectId, verificationId, data = {}) {
    getVerificationRowOrThrow(projectId, verificationId);
    const content = String(data.content || "").trim();
    if (!content) throw new Error("验证项内容不能为空");
    let kind = "human";
    if (data.kind !== undefined) {
      kind = String(data.kind);
      if (!["human", "agent", "assertion"].includes(kind)) {
        throw new Error(`非法的执行方式: ${kind}（可选 human / agent / assertion）`);
      }
    }
    const instruction = String(data.instruction || "").trim();
    const comment = String(data.comment || "").trim();
    const item = {
      id: shortId(), verificationId,
      category: String(data.category || "").trim(), content,
      note: String(data.note || "").trim(),
      comment,
      kind, instruction,
      createdAt: new Date().toISOString(),
    };
    db.prepare("INSERT INTO verification_items (id, verification_id, category, content, note, comment, kind, instruction, created_at) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(item.id, verificationId, item.category, item.content, item.note, item.comment, item.kind, item.instruction, item.createdAt);
    logAudit(projectId, "创建验证项", "verification_item", item.id, null,
      JSON.stringify({ verificationId, category: item.category, kind: item.kind, content: auditText(content) }));
    return verificationItemRowToObject(db.prepare("SELECT * FROM verification_items WHERE id = ?").get(item.id));
  }

  function updateVerificationItem(projectId, id, data = {}) {
    const row = db.prepare("SELECT * FROM verification_items WHERE id = ?").get(id);
    if (!row) throw new Error(`验证项 ${id} 不存在`);
    getVerificationRowOrThrow(projectId, row.verification_id);
    const content = data.content !== undefined ? String(data.content).trim() : row.content;
    if (!content) throw new Error("验证项内容不能为空");
    const note = data.note !== undefined ? String(data.note).trim() : row.note || "";
    const category = data.category !== undefined ? String(data.category).trim() : row.category || "";
    const instruction = data.instruction !== undefined ? String(data.instruction).trim() : row.instruction || "";
    const comment = data.comment !== undefined ? String(data.comment).trim() : row.comment || "";
    let kind = row.kind || "human";
    if (data.kind !== undefined) {
      kind = String(data.kind);
      if (!["human", "agent", "assertion"].includes(kind)) {
        throw new Error(`非法的执行方式: ${kind}（可选 human / agent / assertion）`);
      }
    }
    db.prepare("UPDATE verification_items SET content = ?, note = ?, comment = ?, category = ?, kind = ?, instruction = ? WHERE id = ?").run(content, note, comment, category, kind, instruction, id);
    logAudit(projectId, "编辑验证项", "verification_item", id,
      JSON.stringify({ content: auditText(row.content) }), JSON.stringify({ content: auditText(content) }));
    return verificationItemRowToObject(db.prepare("SELECT * FROM verification_items WHERE id = ?").get(id));
  }

  function toggleVerificationItem(projectId, id) {
    const row = db.prepare("SELECT * FROM verification_items WHERE id = ?").get(id);
    if (!row) throw new Error(`验证项 ${id} 不存在`);
    getVerificationRowOrThrow(projectId, row.verification_id);
    const now = new Date().toISOString();
    const next = row.status ? 0 : 1;
    db.prepare("UPDATE verification_items SET status = ?, checked_at = ?, checked_by = ? WHERE id = ?")
      .run(next, next ? now : null, next ? "owner" : null, id);
    logAudit(projectId, next ? "验证通过" : "验证退回", "verification_item", id,
      JSON.stringify({ status: row.status }), JSON.stringify({ status: next }));
    return verificationItemRowToObject(db.prepare("SELECT * FROM verification_items WHERE id = ?").get(id));
  }

  function deleteVerificationItem(projectId, id) {
    const row = db.prepare("SELECT * FROM verification_items WHERE id = ?").get(id);
    if (!row) throw new Error(`验证项 ${id} 不存在`);
    getVerificationRowOrThrow(projectId, row.verification_id);
    db.prepare("DELETE FROM verification_items WHERE id = ?").run(id);
    logAudit(projectId, "删除验证项", "verification_item", id,
      JSON.stringify({ content: auditText(row.content) }), null);
    return true;
  }

 // ===== 数据断言（P1）：instruction 存四元组 JSON，后端查库断言（方案 2997e698）=====

 // 断言目标表白名单（防任意查询）：target 按「表名:id」解析，表名必须在集合内
  const ASSERTION_TABLES = new Set([
    "projects", "tasks", "plans", "requirements", "comments", "verifications",
    "verification_items", "quick_tasks", "annotations", "notes", "files", "versions",
  ]);
 // 第一版操作符集合（第八节「不做」：无 DSL、无嵌套、无组合、无聚合）
  const ASSERTION_OPS = new Set([
    "not_null", "null", "eq", "neq", "gt", "gte", "lt", "lte", "contains",
  ]);
  /** 操作符中文标签（前端摘要同口径） */
  const ASSERTION_OP_LABELS = {
    not_null: "非空", null: "为空", eq: "等于", neq: "不等于",
    gt: "大于", gte: "≥", lt: "小于", lte: "≤", contains: "包含",
  };
 // 各表 JSON 列（取值后先解析再比较；解析失败按原字符串参与比较）
  const ASSERTION_JSON_COLUMNS = {
    projects: ["members", "session_ids"],
    tasks: ["assignees"],
    comments: ["quote_anchor", "quote_text"],
    verifications: ["task_ids", "plan_ids"],
    verification_items: ["evidence"],
    versions: ["extra_json"],
  };

  /**
   * 解析断言 instruction（四元组 JSON：{target:"表名:id", field, op, value}）
   * @returns {{ok: true, assertion: {table,rowId,field,op,value}} | {ok: false, reason: string}}
   *   ok=false = 结构不合法（invalid），不执行不报错
   */
  function parseAssertionInstruction(instruction) {
    let a;
    try {
      a = JSON.parse(instruction);
    } catch {
      return { ok: false, reason: "断言定义不是合法 JSON" };
    }
    if (!a || typeof a !== "object" || Array.isArray(a)) {
      return { ok: false, reason: "断言定义必须是对象" };
    }
    const target = typeof a.target === "string" ? a.target.trim() : "";
    const field = typeof a.field === "string" ? a.field.trim() : "";
    const op = typeof a.op === "string" ? a.op.trim() : "";
    if (!target) return { ok: false, reason: "断言缺少 target（表名:id）" };
    const sep = target.indexOf(":");
    if (sep <= 0 || sep === target.length - 1) {
      return { ok: false, reason: `target 必须为「表名:id」格式，收到「${target}」` };
    }
    const table = target.slice(0, sep);
    const rowId = target.slice(sep + 1);
    if (!ASSERTION_TABLES.has(table)) {
      return { ok: false, reason: `目标表「${table}」不在断言白名单` };
    }
    if (!field) return { ok: false, reason: "断言缺少 field" };
    if (!ASSERTION_OPS.has(op)) return { ok: false, reason: `非法的断言操作符: ${op}` };
    return { ok: true, assertion: { table, rowId, field, op, value: a.value ?? null } };
  }

  /** JSON 列取解析后的值参与比较（普通列原样取，缺列/空值兑底 null） */
  function assertionCellValue(row, table, field) {
    const raw = row[field];
    const jsonCols = ASSERTION_JSON_COLUMNS[table] || [];
    if (jsonCols.includes(field) && typeof raw === "string") {
      try { return JSON.parse(raw); } catch { return raw; }
    }
    return raw === undefined || raw === null ? null : raw;
  }

  /** eq 的类型宽容比较：期望数值按 Number 比较对象（数组/对象按 JSON 序列化） */
  function assertionEq(actual, expected) {
    if (typeof expected === "number" || typeof expected === "boolean") {
      if (actual === null || actual === "") return false;
      const a = Number(actual);
      return Number.isFinite(a) && a === Number(expected);
    }
    if (expected !== null && typeof expected === "object") {
      return JSON.stringify(actual) === JSON.stringify(expected);
    }
    if (expected === null || expected === undefined || expected === "") {
      return actual === null || actual === "";
    }
    return String(actual) === String(expected);
  }

  /** 按操作符比较，返回 {pass, reason?}；reason 为失败原因（拒勾依据） */
  function assertionCompare(actual, op, expected) {
    const empty = actual === null || actual === "" || actual === undefined;
    switch (op) {
      case "not_null":
        return empty ? { pass: false, reason: "字段为空" } : { pass: true };
      case "null":
        return empty ? { pass: true } : { pass: false, reason: "字段非空" };
      case "eq":
        return assertionEq(actual, expected)
          ? { pass: true }
          : { pass: false, reason: `期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}` };
      case "neq":
        return !assertionEq(actual, expected)
          ? { pass: true }
          : { pass: false, reason: `不期望相等，实际 ${JSON.stringify(actual)}` };
      case "contains":
        return String(actual ?? "").includes(String(expected ?? ""))
          ? { pass: true }
          : { pass: false, reason: `值 ${JSON.stringify(actual)} 不包含「${expected}」` };
      default: {
        // gt / gte / lt / lte：数值比较
        if (empty || !Number.isFinite(Number(actual))) {
          return { pass: false, reason: `字段值 ${JSON.stringify(actual)} 不是数值，无法数值比较` };
        }
        if (expected === null || expected === "" || !Number.isFinite(Number(expected))) {
          return { pass: false, reason: `期望值 ${JSON.stringify(expected)} 不是数值` };
        }
        const a = Number(actual);
        const e = Number(expected);
        const okByOp =
          op === "gt" ? a > e :
          op === "gte" ? a >= e :
          op === "lt" ? a < e : a <= e;
        return okByOp ? { pass: true } : { pass: false, reason: `期望 ${ASSERTION_OP_LABELS[op]} ${e}，实际 ${a}` };
      }
    }
  }

  /**
   * 执行单条数据断言（安全边界：表名白名单 + 操作符集合，表名插值前已过白名单校验）
   * @param {{instruction?: string}} item 验证项行（kind=assertion）
   * @returns {{state: "pass"|"fail"|"invalid", reason?: string}}
   *   invalid = 结构不合法（JSON 解析失败/白名单外/缺字段/非法操作符），不执行不报错
   *   fail    = 结构合法但断言不通过（含原因），拒勾
   *   pass    = 断言通过，可回填证据自动勾选
   */
  function runAssertion(item) {
    const parsed = parseAssertionInstruction(item?.instruction || "");
    if (!parsed.ok) return { state: "invalid", reason: parsed.reason };
    const { table, rowId, field, op, value } = parsed.assertion;
    const row = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(rowId);
    if (!row) return { state: "fail", reason: `目标 ${table}:${rowId} 不存在` };
    if (!(field in row)) return { state: "invalid", reason: `表 ${table} 无字段「${field}」` };
    const actual = assertionCellValue(row, table, field);
    const cmp = assertionCompare(actual, op, value);
    return cmp.pass ? { state: "pass" } : { state: "fail", reason: cmp.reason || "断言不通过" };
  }

  /**
   * 批量执行断言验证项（kind=assertion）：逐条独立，对齐批量操作范式。
   * 通过 → 回填 evidence（runner:"assertion"）自动勾选；已勾选项幂等更新证据，审计记「验证证据更新」。
   * 失败/invalid → 返回原因，拒绝勾选（护栏语义与 agent 项一致）。
   * @param {string[]} ids 最多 50 个
   * @returns {{success: Array<{id:string, updated:boolean, summary:string}>, failed: Array<{id:string|null,index:number,error:string}>}}
   */
  function verifyAssertionItems(projectId, ids) {
    if (!Array.isArray(ids) || ids.length === 0) throw new Error("ids 不能为空");
    if (ids.length > 50) throw new Error("单次最多执行 50 个断言项");
    const success = [];
    const failed = [];
    ids.forEach((id, i) => {
      const index = i + 1;
      if (!id) {
        failed.push({ id: null, index, error: "缺少验证项 ID" });
        return;
      }
      try {
        const row = db.prepare("SELECT * FROM verification_items WHERE id = ?").get(id);
        if (!row) throw new Error(`验证项 ${id} 不存在`);
        getVerificationRowOrThrow(projectId, row.verification_id);
        if ((row.kind || "human") !== "assertion") {
          throw new Error(`验证项 ${id} 不是 assertion 类型（当前 ${row.kind || "human"}），断言执行仅支持 assertion 项`);
        }
        const res = runAssertion(row);
        if (res.state === "invalid") throw new Error(`断言定义无效：${res.reason}`);
        if (res.state === "fail") throw new Error(`断言未通过：${res.reason}`);
        const assertion = parseAssertionInstruction(row.instruction).assertion;
        const now = new Date().toISOString();
        const summary = `断言通过：${assertion.field} ${ASSERTION_OP_LABELS[assertion.op] || assertion.op}`;
        const evidence = JSON.stringify({
          runner: "assertion",
          runAt: now,
          summary,
          detail: `target=${assertion.table}:${assertion.rowId} · op=${assertion.op}${
            assertion.value !== null && assertion.value !== undefined ? ` · value=${JSON.stringify(assertion.value)}` : ""
          }`,
        });
        db.prepare("UPDATE verification_items SET status = 1, checked_at = ?, checked_by = ?, evidence = ? WHERE id = ?")
          .run(now, "assertion", evidence, id);
        const wasDone = !!row.status;
        logAudit(projectId, wasDone ? "验证证据更新" : "验证通过", "verification_item", id,
          JSON.stringify({ status: row.status }),
          JSON.stringify({ status: 1, evidence: { runner: "assertion", runAt: now, summary: auditText(summary) } }));
        success.push({ id, updated: wasDone, summary });
      } catch (e) {
        failed.push({ id: id || null, index, error: e.message });
      }
    });
    return { success, failed };
  }

  /**
 * 证据回填（Agent 化）：Agent 执行验证指令后回填证据并自动勾选。
   * 仅接受 kind=agent 的验证项（human 项走 toggle；assertion 项待断言引擎）。
   * 批量逐条独立：单条失败不影响其他；已勾选项幂等更新证据（重跑场景），审计记「验证证据更新」。
   * @param {Array<{id: string, evidence: {runner: string, summary: string, detail?: string, runAt?: string}}>} items 最多 50 条
   * @returns {{success: Array<{id:string, updated:boolean}>, failed: Array<{id:string|null,index:number,error:string}>}}
   */
  function reportVerificationResult(projectId, items) {
    if (!Array.isArray(items) || items.length === 0) throw new Error("items 不能为空");
    if (items.length > 50) throw new Error("单次最多回填 50 个验证项");
    const success = [];
    const failed = [];
    items.forEach((it, i) => {
      const index = i + 1;
      if (!it || !it.id) {
        failed.push({ id: it?.id || null, index, error: "缺少验证项 ID" });
        return;
      }
      try {
        const ev = it.evidence || {};
        const runner = String(ev.runner || "").trim();
        const summary = String(ev.summary || "").trim();
        if (!runner) throw new Error("evidence.runner 不能为空（执行方标识，如 agent:common）");
        if (!summary) throw new Error("evidence.summary 不能为空（一句话结论）");
        const row = db.prepare("SELECT * FROM verification_items WHERE id = ?").get(it.id);
        if (!row) throw new Error(`验证项 ${it.id} 不存在`);
        getVerificationRowOrThrow(projectId, row.verification_id);
        if ((row.kind || "human") !== "agent") {
          throw new Error(`验证项 ${it.id} 不是 agent 类型（当前 ${row.kind || "human"}），证据回填仅支持 agent 项`);
        }
        const now = new Date().toISOString();
        const evidence = JSON.stringify({
          runner,
          runAt: ev.runAt ? String(ev.runAt) : now,
          summary,
          ...(ev.detail ? { detail: String(ev.detail) } : {}),
        });
        db.prepare("UPDATE verification_items SET status = 1, checked_at = ?, checked_by = ?, evidence = ? WHERE id = ?")
          .run(now, runner, evidence, it.id);
        const wasDone = !!row.status;
        logAudit(projectId, wasDone ? "验证证据更新" : "验证通过", "verification_item", it.id,
          JSON.stringify({ status: row.status }),
          JSON.stringify({ status: 1, evidence: { runner, runAt: now, summary: auditText(summary) } }));
        success.push({ id: it.id, updated: wasDone });
      } catch (e) {
        failed.push({ id: it?.id || null, index, error: e.message });
      }
    });
    return { success, failed };
  }

 // ===== 批量操作（范式对齐 tasks 模块）=====

  /**
   * 批量创建验证卡（事务包裹：任一条失败整体回滚，对齐 createTasks 范式）
   * @param {Array<{name: string, taskIds?, planIds?, note?}>} items 最多 50 条
   * @returns {Array} 创建后的验证卡对象列表
   */
  function createVerifications(projectId, items) {
    if (!Array.isArray(items) || items.length === 0) throw new Error("items 不能为空");
    if (items.length > 50) throw new Error("单次最多创建 50 个验证卡");
    for (const [i, it] of items.entries()) {
      if (!it || !String(it.name || "").trim()) throw new Error(`第 ${i + 1} 个验证卡缺少名称`);
    }
    return db.transaction(() =>
      items.map((it, i) => {
        try {
          return createVerification(projectId, it);
        } catch (e) {
          throw new Error(`第 ${i + 1} 个验证卡：${e.message}`);
        }
      })
    )();
  }

  /**
   * 单卡内批量创建验证项（事务包裹：任一条失败整体回滚；建卡后一次导入检查清单的高频场景）
   * @param {Array<{content: string, category?, note?}>} items 最多 50 条
   * @returns {Array} 创建后的验证项对象列表
   */
  function createVerificationItems(projectId, verificationId, items) {
    getVerificationRowOrThrow(projectId, verificationId);
    if (!Array.isArray(items) || items.length === 0) throw new Error("items 不能为空");
    if (items.length > 50) throw new Error("单次最多创建 50 个验证项");
    for (const [i, it] of items.entries()) {
      if (!it || !String(it.content || "").trim()) throw new Error(`第 ${i + 1} 个验证项缺少内容`);
    }
    return db.transaction(() =>
      items.map((it, i) => {
        try {
          return createVerificationItem(projectId, verificationId, it);
        } catch (e) {
          throw new Error(`第 ${i + 1} 个验证项：${e.message}`);
        }
      })
    )();
  }

  /**
   * 批量编辑验证项（逐条独立语义，对齐 updateTasks 范式）
   * @param {Array<{id: string, content?, category?, note?}>} items 最多 50 条
   * @returns {{success: Array<{id:string}>, failed: Array<{id:string|null,index:number,error:string}>}}
   */
  function updateVerificationItems(projectId, items) {
    if (!Array.isArray(items) || items.length === 0) throw new Error("items 不能为空");
    if (items.length > 50) throw new Error("单次最多编辑 50 个验证项");
    const success = [];
    const failed = [];
    items.forEach((it, i) => {
      const index = i + 1;
      if (!it || !it.id) {
        failed.push({ id: it?.id || null, index, error: "缺少验证项 ID" });
        return;
      }
      try {
        updateVerificationItem(projectId, it.id, it);
        success.push({ id: it.id });
      } catch (e) {
        failed.push({ id: it.id, index, error: e.message });
      }
    });
    return { success, failed };
  }

  /**
   * 批量勾选/退回验证项（items[].done 为目标态，幂等：已是目标态则跳过不改勾选时间）
   * 逐条独立：写勾选时间/操作人 + 逐条审计「验证通过/验证退回」（仅实际变化时）
   * @param {Array<{id: string, done: boolean}>} items 最多 50 条
   * @returns {{success: Array<{id:string,status:boolean}>, failed: Array<{id:string|null,index:number,error:string}>}}
   */
  function toggleVerificationItems(projectId, items) {
    if (!Array.isArray(items) || items.length === 0) throw new Error("items 不能为空");
    if (items.length > 50) throw new Error("单次最多操作 50 个验证项");
    const success = [];
    const failed = [];
    items.forEach((it, i) => {
      const index = i + 1;
      if (!it || !it.id) {
        failed.push({ id: it?.id || null, index, error: "缺少验证项 ID" });
        return;
      }
      if (typeof it.done !== "boolean") {
        failed.push({ id: it.id, index, error: "done 必须为布尔值（目标状态）" });
        return;
      }
      try {
        const row = db.prepare("SELECT * FROM verification_items WHERE id = ?").get(it.id);
        if (!row) throw new Error(`验证项 ${it.id} 不存在`);
        getVerificationRowOrThrow(projectId, row.verification_id);
        if (!!row.status === it.done) {
          // 幂等：已是目标态，不重复写勾选时间与审计
          success.push({ id: it.id, status: it.done });
          return;
        }
        const now = new Date().toISOString();
        db.prepare("UPDATE verification_items SET status = ?, checked_at = ?, checked_by = ? WHERE id = ?")
          .run(it.done ? 1 : 0, it.done ? now : null, it.done ? "owner" : null, it.id);
        logAudit(projectId, it.done ? "验证通过" : "验证退回", "verification_item", it.id,
          JSON.stringify({ status: row.status }), JSON.stringify({ status: it.done ? 1 : 0 }));
        success.push({ id: it.id, status: it.done });
      } catch (e) {
        failed.push({ id: it.id, index, error: e.message });
      }
    });
    return { success, failed };
  }

  /**
   * 批量删除验证项（逐条独立语义；含内容快照审计）
   * @param {string[]} ids 最多 50 个
   * @returns {{success: Array<{id:string}>, failed: Array<{id:string|null,index:number,error:string}>}}
   */
  function deleteVerificationItems(projectId, ids) {
    if (!Array.isArray(ids) || ids.length === 0) throw new Error("ids 不能为空");
    if (ids.length > 50) throw new Error("单次最多删除 50 个验证项");
    const success = [];
    const failed = [];
    ids.forEach((id, i) => {
      const index = i + 1;
      if (!id) {
        failed.push({ id: null, index, error: "缺少验证项 ID" });
        return;
      }
      try {
        deleteVerificationItem(projectId, id);
        success.push({ id });
      } catch (e) {
        failed.push({ id, index, error: e.message });
      }
    });
    return { success, failed };
  }

  /**
   * 批量删除验证卡（逐条独立语义；卡内验证项由外键级联删除）
   * @param {string[]} verificationIds 最多 50 个
   * @returns {{success: Array<{id:string}>, failed: Array<{id:string|null,index:number,error:string}>}}
   */
  function deleteVerifications(projectId, verificationIds) {
    if (!Array.isArray(verificationIds) || verificationIds.length === 0) throw new Error("verificationIds 不能为空");
    if (verificationIds.length > 50) throw new Error("单次最多删除 50 个验证卡");
    const success = [];
    const failed = [];
    verificationIds.forEach((id, i) => {
      const index = i + 1;
      if (!id) {
        failed.push({ id: null, index, error: "缺少验证卡 ID" });
        return;
      }
      try {
        deleteVerification(projectId, id);
        success.push({ id });
      } catch (e) {
        failed.push({ id, index, error: e.message });
      }
    });
    return { success, failed };
  }


  // ===== 验证分类字典（分组管理）=====

  const DEFAULT_VERIFICATION_CATEGORIES = ["功能验证", "边界与异常", "回归验证"];
  /** 新项目预置默认分类（createProject 内调用） */
  function seedVerificationCategories(projectId) {
    const ins = db.prepare(
      "INSERT OR IGNORE INTO verification_categories (id, project_id, name, created_at) VALUES (?,?,?,?)"
    );
    const now = new Date().toISOString();
    for (const name of DEFAULT_VERIFICATION_CATEGORIES) ins.run(shortId(), projectId, name, now);
  }

  function listVerificationCategories(projectId) {
    const rows = db.prepare(
      "SELECT * FROM verification_categories WHERE project_id = ? ORDER BY created_at ASC, id"
    ).all(projectId);
    return { total: rows.length, items: rows.map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at })) };
  }

  function createVerificationCategory(projectId, name) {
    const n = String(name || "").trim();
    if (!n) throw new Error("分类名称不能为空");
    if (n.length > 20) throw new Error("分类名称最长 20 字");
    const dup = db.prepare("SELECT 1 FROM verification_categories WHERE project_id = ? AND name = ?").get(projectId, n);
    if (dup) throw new Error(`分类「${n}」已存在`);
    const id = shortId();
    db.prepare("INSERT INTO verification_categories (id, project_id, name, created_at) VALUES (?,?,?,?)")
      .run(id, projectId, n, new Date().toISOString());
    logAudit(projectId, "新建验证分类", "verification_category", id, null, JSON.stringify({ name: n }));
    return { id, name: n };
  }

  /** 重命名字典项并同步该分类下所有验证项 */
  function renameVerificationCategory(projectId, id, name) {
    const row = db.prepare("SELECT * FROM verification_categories WHERE id = ? AND project_id = ?").get(id, projectId);
    if (!row) throw new Error(`分类 ${id} 不存在`);
    const n = String(name || "").trim();
    if (!n) throw new Error("分类名称不能为空");
    if (n.length > 20) throw new Error("分类名称最长 20 字");
    if (n !== row.name) {
      const dup = db.prepare("SELECT 1 FROM verification_categories WHERE project_id = ? AND name = ?").get(projectId, n);
      if (dup) throw new Error(`分类「${n}」已存在`);
      db.prepare("UPDATE verification_categories SET name = ? WHERE id = ?").run(n, id);
      db.prepare("UPDATE verification_items SET category = ? WHERE verification_id IN (SELECT id FROM verifications WHERE project_id = ?) AND category = ?")
        .run(n, projectId, row.name);
      logAudit(projectId, "重命名验证分类", "verification_category", id,
        JSON.stringify({ name: row.name }), JSON.stringify({ name: n }));
    }
    return { id, name: n };
  }

  /** 删字典项：该分类下所有验证项归入「通用」（category 置空） */
  function deleteVerificationCategory(projectId, id) {
    const row = db.prepare("SELECT * FROM verification_categories WHERE id = ? AND project_id = ?").get(id, projectId);
    if (!row) throw new Error(`分类 ${id} 不存在`);
    db.prepare("UPDATE verification_items SET category = '' WHERE verification_id IN (SELECT id FROM verifications WHERE project_id = ?) AND category = ?")
      .run(projectId, row.name);
    db.prepare("DELETE FROM verification_categories WHERE id = ?").run(id);
    logAudit(projectId, "删除验证分类", "verification_category", id, JSON.stringify({ name: row.name }), null);
    return true;
  }

  /** 批量清空某验证卡内某分类的验证项 */
  function clearVerificationItems(projectId, verificationId, category) {
    getVerificationRowOrThrow(projectId, verificationId);
    const cat = String(category || "").trim();
    const rows = db.prepare(
      "SELECT id, content FROM verification_items WHERE verification_id = ? AND COALESCE(category, '') = ?"
    ).all(verificationId, cat);
    if (rows.length === 0) throw new Error("该分组下没有验证项");
    const run = db.transaction(() => {
      db.prepare("DELETE FROM verification_items WHERE verification_id = ? AND COALESCE(category, '') = ?")
        .run(verificationId, cat);
      logAudit(projectId, "清空验证分组", "verification", verificationId,
        null, JSON.stringify({ category: cat, count: rows.length }));
    });
    run();
    return { deleted: rows.length };
  }

  return {
    verificationRowToObject,
    verificationWithMeta,
    listVerifications,
    getVerificationRowOrThrow,
    getVerificationGlobal,
    normalizeVerificationTaskIds,
    normalizeVerificationPlanIds,
    createVerification,
    updateVerification,
    deleteVerification,
    verificationItemRowToObject,
    listVerificationItems,
    createVerificationItem,
    updateVerificationItem,
    toggleVerificationItem,
    reportVerificationResult,
    deleteVerificationItem,
    runAssertion,
    verifyAssertionItems,
 // 批量
    createVerifications,
    createVerificationItems,
    updateVerificationItems,
    toggleVerificationItems,
    deleteVerificationItems,
    deleteVerifications,
    seedVerificationCategories,
    listVerificationCategories,
    createVerificationCategory,
    renameVerificationCategory,
    deleteVerificationCategory,
    clearVerificationItems,
  };
}
