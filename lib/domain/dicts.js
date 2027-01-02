/**
 * 通用字典域模块：分类 + 明细。
 *
 * 约定：
 * - 内置分类（code 固定、不可删、可改名）：
 *   - project_set「项目集」：明细 id 即 projects.project_set_id，被项目 / 代码仓库引用时不可删
 *   - command_preset「常用命令」：代码仓库「添加命令」弹窗的快捷项（value = 命令内容，name = 命令名称，remark = 备注）
 * - 明细字段：name（名称，可编辑）、value（值，可编辑，仅同分类内唯一）、remark、enabled、sort
 * - 唯一性：同分类内 name 唯一、value 唯一
 * - 批量方法（create/update/delete 复数）整批事务：任一失败整体回滚
 */
export const PROJECT_SET_CODE = "project_set";
export const COMMAND_PRESET_CODE = "command_preset";
const BUILTIN_CODES = new Set([PROJECT_SET_CODE, COMMAND_PRESET_CODE]);

const NAME_MAX = 20;
const VALUE_MAX = 50;
const REMARK_MAX = 200;

export function createDictsModule(ctx) {
  const { db, shortId } = ctx;
  const logAudit = (...a) => ctx.logAudit(...a);
  const today = () => new Date().toISOString().slice(0, 10);

  function trimStr(v) {
    return v === undefined || v === null ? "" : String(v).trim();
  }

  function categoryRowToObject(c, itemCount) {
    return {
      id: c.id,
      code: c.code,
      name: c.name,
      remark: c.remark || "",
      sort: c.sort,
      createdAt: c.created_at,
      builtin: BUILTIN_CODES.has(c.code),
      itemCount: itemCount ?? 0,
    };
  }

  function itemRowToObject(i, refCount) {
    return {
      id: i.id,
      categoryId: i.category_id,
      name: i.name,
      value: i.value,
      remark: i.remark || "",
      enabled: !!i.enabled,
      sort: i.sort,
      createdAt: i.created_at,
      refCount: refCount ?? 0,
    };
  }

  // ===== 分类 =====

  function listDictCategories() {
    const rows = db.prepare(`
      SELECT c.*, (SELECT COUNT(*) FROM dict_items i WHERE i.category_id = c.id) AS item_count
      FROM dict_categories c
      ORDER BY c.sort IS NULL, c.sort, c.created_at, c.id
    `).all();
    return rows.map((c) => categoryRowToObject(c, c.item_count));
  }

  function getDictCategory(id) {
    const c = db.prepare("SELECT * FROM dict_categories WHERE id = ?").get(id);
    if (!c) return null;
    const n = db.prepare("SELECT COUNT(*) AS n FROM dict_items WHERE category_id = ?").get(id).n;
    return categoryRowToObject(c, n);
  }

  function getDictCategoryByCode(code) {
    const c = db.prepare("SELECT * FROM dict_categories WHERE code = ?").get(code);
    if (!c) return null;
    const n = db.prepare("SELECT COUNT(*) AS n FROM dict_items WHERE category_id = ?").get(c.id).n;
    return categoryRowToObject(c, n);
  }

  function assertCategoryName(name, excludeId) {
    const s = trimStr(name);
    if (!s) throw new Error("分类名称不能为空");
    if (s.length > NAME_MAX) throw new Error(`分类名称最多 ${NAME_MAX} 个字符`);
    const dup = excludeId
      ? db.prepare("SELECT 1 FROM dict_categories WHERE name = ? AND id != ?").get(s, excludeId)
      : db.prepare("SELECT 1 FROM dict_categories WHERE name = ?").get(s);
    if (dup) throw new Error(`分类名称「${s}」已存在`);
    return s;
  }

  function createDictCategory(data = {}) {
    const name = assertCategoryName(data.name);
    const remark = trimStr(data.remark);
    if (remark.length > REMARK_MAX) throw new Error(`备注最多 ${REMARK_MAX} 个字符`);
    const id = shortId();
    const maxSort = db.prepare("SELECT COALESCE(MAX(sort), -1) AS m FROM dict_categories").get().m;
    const cat = { id, code: `dict_${id}`, name, remark, sort: maxSort + 1, createdAt: today() };
    db.prepare(
      "INSERT INTO dict_categories (id, code, name, remark, sort, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(cat.id, cat.code, cat.name, cat.remark, cat.sort, cat.createdAt);
    logAudit(null, "新增字典分类", "dict", cat.id, null, JSON.stringify({ name, code: cat.code }));
    return getDictCategory(id);
  }

  function updateDictCategory(id, data = {}) {
    const cur = getDictCategory(id);
    if (!cur) throw new Error("字典分类不存在");
    const next = { name: cur.name, remark: cur.remark };
    if (data.name !== undefined) next.name = assertCategoryName(data.name, id);
    if (data.remark !== undefined) {
      next.remark = trimStr(data.remark);
      if (next.remark.length > REMARK_MAX) throw new Error(`备注最多 ${REMARK_MAX} 个字符`);
    }
    if (next.name !== cur.name || next.remark !== cur.remark) {
      db.prepare("UPDATE dict_categories SET name = ?, remark = ? WHERE id = ?").run(next.name, next.remark, id);
      logAudit(null, "更新字典分类", "dict", id, JSON.stringify({ name: cur.name, remark: cur.remark }), JSON.stringify(next));
    }
    return getDictCategory(id);
  }

  function deleteDictCategory(id) {
    const cur = getDictCategory(id);
    if (!cur) throw new Error("字典分类不存在");
    if (cur.builtin) throw new Error("内置分类不可删除");
    if (cur.itemCount > 0) throw new Error(`分类「${cur.name}」下还有 ${cur.itemCount} 条明细，无法删除`);
    db.prepare("DELETE FROM dict_categories WHERE id = ?").run(id);
    logAudit(null, "删除字典分类", "dict", id, JSON.stringify({ name: cur.name }), null);
    return true;
  }

  function reorderDictCategories(ids) {
    if (!Array.isArray(ids)) throw new Error("ids 必须为数组");
    const upd = db.prepare("UPDATE dict_categories SET sort = ? WHERE id = ?");
    db.transaction(() => {
      ids.forEach((id, i) => upd.run(i, id));
    })();
    logAudit(null, "排序字典分类", "dict", null, null, JSON.stringify({ ids }));
    return true;
  }

  // ===== 明细 =====

  /** 项目集引用计数：项目 + 代码仓库登记都会引用；其他分类为 0 */
  function projectSetUsage() {
    const rows = db.prepare(
      "SELECT project_set_id AS id, COUNT(*) AS n FROM projects WHERE project_set_id IS NOT NULL AND project_set_id != '' GROUP BY project_set_id"
    ).all();
    const map = new Map(rows.map((r) => [r.id, r.n]));
    try {
      const codeRows = db.prepare(
        "SELECT project_set_id AS id, COUNT(*) AS n FROM code_repos WHERE project_set_id IS NOT NULL AND project_set_id != '' GROUP BY project_set_id"
      ).all();
      for (const r of codeRows) map.set(r.id, (map.get(r.id) || 0) + r.n);
    } catch { /* 老库无 code_repos 表时忽略 */ }
    return map;
  }

  function spreadItems(rows, category) {
    if (!category || category.code !== PROJECT_SET_CODE) return rows.map((r) => itemRowToObject(r));
    const usage = projectSetUsage();
    return rows.map((r) => itemRowToObject(r, usage.get(r.id) || 0));
  }

  function listDictItems(categoryId, opts = {}) {
    const category = getDictCategory(categoryId);
    if (!category) throw new Error("字典分类不存在");
    let rows = db.prepare(
      "SELECT * FROM dict_items WHERE category_id = ? ORDER BY sort IS NULL, sort, created_at, id"
    ).all(categoryId);
    const kw = trimStr(opts.keyword).toLowerCase();
    if (kw) {
      rows = rows.filter((r) =>
        [r.name, r.value, r.remark].some((v) => String(v || "").toLowerCase().includes(kw))
      );
    }
    return spreadItems(rows, category);
  }

  function getDictItem(id) {
    const r = db.prepare("SELECT * FROM dict_items WHERE id = ?").get(id);
    if (!r) return null;
    const cat = db.prepare("SELECT * FROM dict_categories WHERE id = ?").get(r.category_id) || null;
    return spreadItems([r], cat)[0];
  }

  function assertItemFields(categoryId, name, value, excludeId) {
    const n = trimStr(name);
    const v = trimStr(value);
    if (!n) throw new Error("明细名称不能为空");
    if (n.length > NAME_MAX) throw new Error(`明细名称最多 ${NAME_MAX} 个字符`);
    if (!v) throw new Error("明细值不能为空");
    if (v.length > VALUE_MAX) throw new Error(`明细值最多 ${VALUE_MAX} 个字符`);
    const nameDup = excludeId
      ? db.prepare("SELECT 1 FROM dict_items WHERE category_id = ? AND name = ? AND id != ?").get(categoryId, n, excludeId)
      : db.prepare("SELECT 1 FROM dict_items WHERE category_id = ? AND name = ?").get(categoryId, n);
    if (nameDup) throw new Error(`名称「${n}」在该分类下已存在`);
    const valueDup = excludeId
      ? db.prepare("SELECT 1 FROM dict_items WHERE category_id = ? AND value = ? AND id != ?").get(categoryId, v, excludeId)
      : db.prepare("SELECT 1 FROM dict_items WHERE category_id = ? AND value = ?").get(categoryId, v);
    if (valueDup) throw new Error(`值「${v}」在该分类下已存在`);
    return { name: n, value: v };
  }

  function createDictItem(data = {}) {
    const category = getDictCategory(data.categoryId);
    if (!category) throw new Error("字典分类不存在");
    const { name, value } = assertItemFields(category.id, data.name, data.value);
    const remark = trimStr(data.remark);
    if (remark.length > REMARK_MAX) throw new Error(`备注最多 ${REMARK_MAX} 个字符`);
    const enabled = data.enabled === undefined ? 1 : (data.enabled ? 1 : 0);
    const maxSort = db.prepare("SELECT COALESCE(MAX(sort), -1) AS m FROM dict_items WHERE category_id = ?").get(category.id).m;
    const id = shortId();
    db.prepare(
      "INSERT INTO dict_items (id, category_id, name, value, remark, enabled, sort, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(id, category.id, name, value, remark, enabled, maxSort + 1, today());
    logAudit(null, "新增字典明细", "dict", id, null, JSON.stringify({ categoryId: category.id, name, value }));
    return getDictItem(id);
  }

  function updateDictItem(id, data = {}) {
    const cur = getDictItem(id);
    if (!cur) throw new Error("字典明细不存在");
    const next = { name: cur.name, value: cur.value, remark: cur.remark, enabled: cur.enabled ? 1 : 0 };
    // 名称 / 值都可改：非空、长度、同分类内唯一由 assertItemFields 统一校验
    if (data.name !== undefined || data.value !== undefined) {
      const fields = assertItemFields(
        cur.categoryId,
        data.name !== undefined ? data.name : cur.name,
        data.value !== undefined ? data.value : cur.value,
        id
      );
      next.name = fields.name;
      next.value = fields.value;
    }
    if (data.remark !== undefined) {
      next.remark = trimStr(data.remark);
      if (next.remark.length > REMARK_MAX) throw new Error(`备注最多 ${REMARK_MAX} 个字符`);
    }
    if (data.enabled !== undefined) next.enabled = data.enabled ? 1 : 0;
    db.prepare("UPDATE dict_items SET name = ?, value = ?, remark = ?, enabled = ? WHERE id = ?").run(
      next.name, next.value, next.remark, next.enabled, id
    );
    logAudit(null, "更新字典明细", "dict", id,
      JSON.stringify({ name: cur.name, value: cur.value, remark: cur.remark, enabled: cur.enabled }),
      JSON.stringify({ name: next.name, value: next.value, remark: next.remark, enabled: !!next.enabled }));
    return getDictItem(id);
  }

  function deleteDictItem(id) {
    const cur = getDictItem(id);
    if (!cur) throw new Error("字典明细不存在");
    const category = db.prepare("SELECT code FROM dict_categories WHERE id = ?").get(cur.categoryId);
    if (category?.code === PROJECT_SET_CODE && cur.refCount > 0) {
      throw new Error(`该项目集下还有 ${cur.refCount} 个项目或代码仓库，无法删除`);
    }
    db.prepare("DELETE FROM dict_items WHERE id = ?").run(id);
    logAudit(null, "删除字典明细", "dict", id, JSON.stringify({ name: cur.name, value: cur.value }), null);
    return true;
  }

  function reorderDictItems(ids) {
    if (!Array.isArray(ids)) throw new Error("ids 必须为数组");
    const upd = db.prepare("UPDATE dict_items SET sort = ? WHERE id = ?");
    db.transaction(() => {
      ids.forEach((id, i) => upd.run(i, id));
    })();
    logAudit(null, "排序字典明细", "dict", null, null, JSON.stringify({ ids }));
    return true;
  }

  // ===== 批量（MCP 工具用）：整批事务，任一失败整体回滚 =====

  function createDictCategories(list) {
    if (!Array.isArray(list) || list.length === 0) throw new Error("items 不能为空");
    return db.transaction(() => list.map((it) => createDictCategory(it)))();
  }
  function updateDictCategories(list) {
    if (!Array.isArray(list) || list.length === 0) throw new Error("items 不能为空");
    return db.transaction(() => list.map((it) => updateDictCategory(it.id, it)))();
  }
  function deleteDictCategories(ids) {
    if (!Array.isArray(ids) || ids.length === 0) throw new Error("ids 不能为空");
    return db.transaction(() => {
      for (const id of ids) deleteDictCategory(id);
      return ids.length;
    })();
  }
  function createDictItems(list) {
    if (!Array.isArray(list) || list.length === 0) throw new Error("items 不能为空");
    return db.transaction(() => list.map((it) => createDictItem(it)))();
  }
  function updateDictItems(list) {
    if (!Array.isArray(list) || list.length === 0) throw new Error("items 不能为空");
    return db.transaction(() => list.map((it) => updateDictItem(it.id, it)))();
  }
  function deleteDictItems(ids) {
    if (!Array.isArray(ids) || ids.length === 0) throw new Error("ids 不能为空");
    return db.transaction(() => {
      for (const id of ids) deleteDictItem(id);
      return ids.length;
    })();
  }

  return {
    listDictCategories,
    getDictCategory,
    getDictCategoryByCode,
    createDictCategory,
    updateDictCategory,
    deleteDictCategory,
    reorderDictCategories,
    listDictItems,
    getDictItem,
    createDictItem,
    updateDictItem,
    deleteDictItem,
    reorderDictItems,
    createDictCategories,
    updateDictCategories,
    deleteDictCategories,
    createDictItems,
    updateDictItems,
    deleteDictItems,
  };
}
