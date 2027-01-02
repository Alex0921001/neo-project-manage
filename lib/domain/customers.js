/**
 * 客户管理域模块
 *
 * 覆盖：客户增删改查、客户文件登记/删除、客户备注增删改查、客户关联项目查询。
 *
 * 约定：
 * - 所有金额/统计字段在列表接口里一并返回（fileCount / noteCount / projectCount），前端表格直接用
 * - 文件只做「登记」：存路径与元信息，不复制文件本体；路径失效时 size/ext 为 null
 * - 备注保留原文（含换行与空格），入库不做 trim
 * - 客户被未删除项目引用时禁止删除；归档项目也算引用（用户口径）
 */
import fs from "node:fs";
import path from "node:path";
import { sanitizeHtml, richTextEmpty } from "../sanitize.js";

export function createCustomersModule(ctx) {
  const { db, shortId, escapeLike } = ctx;

  /** 取当前时间（ISO 字符串），与项目其他表 created_at 精度保持一致 */
  const now = () => new Date().toISOString();

  /** 从路径/文件名取扩展名：不读盘，v2 权限模型下也能拿到（文件类型聚合依赖它） */
  function extFromPath(filePath) {
    const base = String(filePath || "").split(/[\\/]/).pop() || "";
    const ext = path.extname(base).slice(1).toLowerCase();
    return ext || null;
  }

  /** 读文件元信息：size 读盘失败兜底 null（登记语义，路径失效也要能存）；ext 不依赖读盘 */
  function readFileMeta(filePath) {
    let size = null;
    try {
      const st = fs.statSync(filePath);
      if (st.isFile()) size = st.size;
    } catch { /* v2 AppHost 无盘外读权限：size 交给路由层 hostFs 补 */ }
    return { size, ext: extFromPath(filePath) };
  }

  /** 客户行 → 对外对象（camelCase） */
  function customerRowToObject(c) {
    return {
      id: c.id,
      name: c.name,
      enName: c.en_name || null,
      industry: c.industry || null,
      createdAt: c.created_at,
      // 统计信息：列表页表格直接展示，避免逐客户再查一次
      fileCount: c.file_count ?? 0,
      noteCount: c.note_count ?? 0,
      projectCount: c.project_count ?? 0,
      codeCount: c.code_count ?? 0,
    };
  }

  /** 客户名称校验：非空 + 长度上限 */
  function assertCustomerName(name, excludeId) {
    if (name === undefined || name === null) throw new Error("客户名称不能为空");
    const s = String(name).trim();
    if (!s) throw new Error("客户名称不能为空");
    if (s.length > 50) throw new Error("客户名称最多 50 个字符");
    const dup = excludeId
      ? db.prepare("SELECT 1 FROM customers WHERE name = ? AND id != ?").get(s, excludeId)
      : db.prepare("SELECT 1 FROM customers WHERE name = ?").get(s);
    if (dup) throw new Error(`客户「${s}」已存在`);
    return s;
  }

  /** 取客户行，不存在则抛错 */
  function getCustomerOrThrow(customerId) {
    const row = db.prepare("SELECT * FROM customers WHERE id = ?").get(customerId);
    if (!row) throw new Error(`客户 ${customerId} 不存在`);
    return row;
  }

  /**
   * 统计子查询：三个计数用相关子查询一次带出，避免 N+1
   * project_count 统计未删除的关联项目（项目删除时关联行会级联清掉，无需额外过滤）
   */
  const STATS_SELECT = `
    (SELECT COUNT(*) FROM customer_files cf WHERE cf.customer_id = c.id) AS file_count,
    (SELECT COUNT(*) FROM customer_notes cn WHERE cn.customer_id = c.id) AS note_count,
    (SELECT COUNT(*) FROM project_customers pc WHERE pc.customer_id = c.id) AS project_count,
    (SELECT COUNT(*) FROM code_repo_customers rc WHERE rc.customer_id = c.id) AS code_count
  `;

  // ===== 客户 CRUD =====

  /**
   * 列出客户（全量，不分页；可按关键词过滤名称/英文名/行业）
   * @param {{ keyword?: string }} [opts]
   */
  function listCustomers(opts = {}) {
    const where = [];
    const params = [];
    if (opts.keyword && String(opts.keyword).trim()) {
      const kw = `%${escapeLike(String(opts.keyword).trim())}%`;
      where.push("(c.name LIKE ? ESCAPE '\\' OR c.en_name LIKE ? ESCAPE '\\' OR c.industry LIKE ? ESCAPE '\\')");
      params.push(kw, kw, kw);
    }
    const sql = `
      SELECT c.*, ${STATS_SELECT}
      FROM customers c
      ${where.length ? "WHERE " + where.join(" AND ") : ""}
      ORDER BY c.created_at DESC, c.id
    `;
    return db.prepare(sql).all(...params).map(customerRowToObject);
  }

  /** 取单个客户（含统计） */
  function getCustomer(customerId) {
    const row = db.prepare(`SELECT c.*, ${STATS_SELECT} FROM customers c WHERE c.id = ?`).get(customerId);
    return row ? customerRowToObject(row) : null;
  }

  /**
   * 新建客户
   * @param {{ name: string, enName?: string, industry?: string }} data
   */
  function createCustomer(data) {
    const name = assertCustomerName(data?.name, null);
    const customer = {
      id: shortId(),
      name,
      en_name: data?.enName ? String(data.enName).trim() || null : null,
      industry: data?.industry ? String(data.industry).trim() || null : null,
      created_at: now(),
    };
    db.prepare(
      "INSERT INTO customers (id, name, en_name, industry, created_at) VALUES (?, ?, ?, ?, ?)"
    ).run(customer.id, customer.name, customer.en_name, customer.industry, customer.created_at);
    return getCustomer(customer.id);
  }

  /**
   * 更新客户（字段不传则保持原值）
   */
  function updateCustomer(customerId, data) {
    const cur = getCustomerOrThrow(customerId);
    const name = data?.name !== undefined ? assertCustomerName(data.name, customerId) : cur.name;
    const enName = data?.enName !== undefined
      ? (data.enName ? String(data.enName).trim() || null : null)
      : cur.en_name;
    const industry = data?.industry !== undefined
      ? (data.industry ? String(data.industry).trim() || null : null)
      : cur.industry;
    db.prepare("UPDATE customers SET name = ?, en_name = ?, industry = ? WHERE id = ?")
      .run(name, enName, industry, customerId);
    return getCustomer(customerId);
  }

  /**
   * 被引用校验：返回引用该客户的项目列表（归档项目也算引用）
   */
  function customerReferencedProjects(customerId) {
    return db.prepare(`
      SELECT p.id, p.name, p.status, p.archived
      FROM project_customers pc
      JOIN projects p ON p.id = pc.project_id
      WHERE pc.customer_id = ?
      ORDER BY p.plan_start DESC, p.id
    `).all(customerId).map((r) => ({
      id: r.id, name: r.name, status: r.status, archived: !!r.archived,
    }));
  }

  /**
   * 删除客户：被项目引用时拒绝（归档也算引用），错误信息带上引用项目名便于定位
   */
  function deleteCustomer(customerId) {
    getCustomerOrThrow(customerId);
    const refs = customerReferencedProjects(customerId);
    if (refs.length) {
      const names = refs.slice(0, 3).map((p) => `「${p.name}」`).join("、");
      const more = refs.length > 3 ? ` 等 ${refs.length} 个项目` : "";
      throw new Error(`该客户已被项目 ${names}${more} 引用，无法删除`);
    }
    db.prepare("DELETE FROM customers WHERE id = ?").run(customerId);
    return true;
  }

  // ===== 客户文件登记 =====

  function customerFileRowToObject(f) {
    return {
      id: f.id,
      customerId: f.customer_id,
      name: f.name,
      path: f.path,
      size: f.size ?? null,
      // 历史行 ext 为 null：从路径名兜底推，保证类型下拉能聚合出选项
      ext: f.ext || extFromPath(f.path || f.name),
      createdAt: f.created_at,
    };
  }

  /** 列出客户文件（可按扩展名、文件名过滤） */
  function listCustomerFiles(customerId, opts = {}) {
    getCustomerOrThrow(customerId);
    const where = ["customer_id = ?"];
    const params = [customerId];
    if (opts.name && String(opts.name).trim()) {
      where.push("name LIKE ? ESCAPE '\\'");
      params.push(`%${escapeLike(String(opts.name).trim())}%`);
    }
    let rows = db.prepare(`
      SELECT * FROM customer_files
      WHERE ${where.join(" AND ")}
      ORDER BY created_at DESC, id
    `).all(...params).map(customerFileRowToObject);
    // 扩展名过滤在映射后做：兼容历史行 ext 为 null（现已从路径名兜底推导）
    if (opts.ext) {
      const want = String(opts.ext).toLowerCase();
      rows = rows.filter((r) => r.ext === want);
    }
    return rows;
  }

  /**
   * 登记客户文件（只存路径与元信息，不复制文件）
   * @param {string} customerId
   * @param {{ path: string, name?: string }} data
   */
  function addCustomerFile(customerId, data) {
    getCustomerOrThrow(customerId);
    const filePath = data?.path ? String(data.path).trim() : "";
    if (!filePath) throw new Error("缺少文件路径");
    const name = data?.name ? String(data.name).trim() : (filePath.split(/[\\/]/).pop() || filePath);
    const meta = readFileMeta(filePath);
    // 路由层可用 hostFs 探到真实大小（v2 盘外读需授权），传进来就优先用
    const size = typeof data?.size === "number" && Number.isFinite(data.size) ? data.size : meta.size;
    const file = {
      id: shortId(),
      customer_id: customerId,
      name,
      path: filePath,
      size,
      ext: meta.ext,
      created_at: now(),
    };
    db.prepare(
      "INSERT INTO customer_files (id, customer_id, name, path, size, ext, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).run(file.id, file.customer_id, file.name, file.path, file.size, file.ext, file.created_at);
    return customerFileRowToObject(file);
  }

  /** 批量登记（单次上限 50，整批在一个事务里，全成功或全回滚） */
  function addCustomerFiles(customerId, items) {
    const list = Array.isArray(items) ? items : [];
    if (!list.length) throw new Error("items 不能为空");
    if (list.length > 50) throw new Error("单次最多登记 50 个文件");
    const run = db.transaction(() => list.map((it) => addCustomerFile(customerId, it)));
    return run();
  }

  function deleteCustomerFile(customerId, fileId) {
    const row = db.prepare("SELECT 1 FROM customer_files WHERE id = ? AND customer_id = ?").get(fileId, customerId);
    if (!row) throw new Error(`文件 ${fileId} 不存在`);
    db.prepare("DELETE FROM customer_files WHERE id = ? AND customer_id = ?").run(fileId, customerId);
    return true;
  }

  /** 取文件路径（供打开文件用） */
  function getCustomerFilePath(customerId, fileId) {
    const row = db.prepare("SELECT path FROM customer_files WHERE id = ? AND customer_id = ?").get(fileId, customerId);
    return row ? row.path : null;
  }

  // ===== 客户备注 =====

  function customerNoteRowToObject(n) {
    return {
      id: n.id,
      customerId: n.customer_id,
      content: n.content,
      createdAt: n.created_at,
    };
  }

  function listCustomerNotes(customerId) {
    getCustomerOrThrow(customerId);
    return db.prepare(`
      SELECT * FROM customer_notes WHERE customer_id = ?
      ORDER BY created_at DESC, id
    `).all(customerId).map(customerNoteRowToObject);
  }

  /**
   * 新建备注：富文本存储（Tiptap HTML），入库前白名单清洗；纯文本老数据也兼容（换行与空格不被破坏）
   */
  function createCustomerNote(customerId, data) {
    getCustomerOrThrow(customerId);
    const raw = data?.content === undefined || data?.content === null ? "" : String(data.content);
    // 只要图片不要文字也算有内容（richTextEmpty 自带资源节点判定）
    if (richTextEmpty(raw)) throw new Error("备注内容不能为空");
    const content = sanitizeHtml(raw);
    const note = { id: shortId(), customer_id: customerId, content, created_at: now() };
    db.prepare(
      "INSERT INTO customer_notes (id, customer_id, content, created_at) VALUES (?, ?, ?, ?)"
    ).run(note.id, note.customer_id, note.content, note.created_at);
    return customerNoteRowToObject(note);
  }

  function updateCustomerNote(customerId, noteId, data) {
    const row = db.prepare("SELECT * FROM customer_notes WHERE id = ? AND customer_id = ?").get(noteId, customerId);
    if (!row) throw new Error(`备注 ${noteId} 不存在`);
    const raw = data?.content === undefined || data?.content === null ? "" : String(data.content);
    if (richTextEmpty(raw)) throw new Error("备注内容不能为空");
    const content = sanitizeHtml(raw);
    db.prepare("UPDATE customer_notes SET content = ? WHERE id = ? AND customer_id = ?")
      .run(content, noteId, customerId);
    return customerNoteRowToObject({ ...row, content });
  }

  function deleteCustomerNote(customerId, noteId) {
    const row = db.prepare("SELECT 1 FROM customer_notes WHERE id = ? AND customer_id = ?").get(noteId, customerId);
    if (!row) throw new Error(`备注 ${noteId} 不存在`);
    db.prepare("DELETE FROM customer_notes WHERE id = ? AND customer_id = ?").run(noteId, customerId);
    return true;
  }

  // ===== 客户关联项目 =====

  /**
   * 客户下的项目列表（时间轴用）：按开始时间倒序，无开始时间排最后
   */
  function listCustomerProjects(customerId) {
    getCustomerOrThrow(customerId);
    return db.prepare(`
      SELECT p.id, p.name, p.plan_start, p.plan_end, p.status, p.archived,
             p.project_set_id, s.name AS project_set_name
      FROM project_customers pc
      JOIN projects p ON p.id = pc.project_id
      LEFT JOIN dict_items s ON s.id = p.project_set_id
      WHERE pc.customer_id = ?
      ORDER BY (p.plan_start IS NULL), p.plan_start DESC, p.id
    `).all(customerId).map((r) => ({
      id: r.id,
      name: r.name,
      planStart: r.plan_start || null,
      planEnd: r.plan_end || null,
      status: r.status,
      archived: !!r.archived,
      projectSetId: r.project_set_id || null,
      projectSetName: r.project_set_name || null,
    }));
  }

  // ===== 项目 ↔ 客户关联 =====

  /** 取项目关联的客户列表 */
  function listProjectCustomers(projectId) {
    return db.prepare(`
      SELECT c.id, c.name, c.en_name, c.industry
      FROM project_customers pc
      JOIN customers c ON c.id = pc.customer_id
      WHERE pc.project_id = ?
      ORDER BY c.created_at, c.id
    `).all(projectId).map((c) => ({
      id: c.id, name: c.name, enName: c.en_name || null, industry: c.industry || null,
    }));
  }

  /**
   * 设置项目关联的客户（全量覆盖语义，传空数组即清空）
   * @param {string} projectId
   * @param {string[]} customerIds
   */
  function setProjectCustomers(projectId, customerIds) {
    const proj = db.prepare("SELECT 1 FROM projects WHERE id = ?").get(projectId);
    if (!proj) throw new Error(`项目 ${projectId} 不存在`);
    const ids = Array.isArray(customerIds) ? [...new Set(customerIds.filter(Boolean))] : [];
    // 先校验全部客户存在，避免部分写入
    for (const cid of ids) {
      const ok = db.prepare("SELECT 1 FROM customers WHERE id = ?").get(cid);
      if (!ok) throw new Error(`客户 ${cid} 不存在`);
    }
    const run = db.transaction(() => {
      db.prepare("DELETE FROM project_customers WHERE project_id = ?").run(projectId);
      const stmt = db.prepare("INSERT INTO project_customers (project_id, customer_id) VALUES (?, ?)");
      for (const cid of ids) stmt.run(projectId, cid);
    });
    run();
    return listProjectCustomers(projectId);
  }

  return {
    listCustomers,
    getCustomer,
    createCustomer,
    updateCustomer,
    deleteCustomer,
    customerReferencedProjects,
    listCustomerFiles,
    addCustomerFile,
    addCustomerFiles,
    deleteCustomerFile,
    getCustomerFilePath,
    listCustomerNotes,
    createCustomerNote,
    updateCustomerNote,
    deleteCustomerNote,
    listCustomerProjects,
    listProjectCustomers,
    setProjectCustomers,
  };
}
