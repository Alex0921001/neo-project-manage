// Project Sets（只读）：项目集数据已迁到通用字典的内置分类 project_set，
// 明细 id 即 projects.project_set_id；增删改走 lib/domain/dicts.js。
export function createProjectSetsModule(ctx) {
  const { db } = ctx;

  function setRowToObject(s) {
    return {
      id: s.id,
      name: s.name,
      value: s.value,
      enabled: !!s.enabled,
      createdAt: s.created_at,
      sort: s.sort,
    };
  }

  function listProjectSets() {
    return db.prepare(`
      SELECT i.id, i.name, i.value, i.enabled, i.sort, i.created_at
      FROM dict_items i JOIN dict_categories c ON c.id = i.category_id
      WHERE c.code = 'project_set'
      ORDER BY i.sort IS NULL, i.sort, i.created_at, i.id
    `).all().map(setRowToObject);
  }

  function getProjectSet(id) {
    const s = db.prepare(`
      SELECT i.id, i.name, i.value, i.enabled, i.sort, i.created_at
      FROM dict_items i JOIN dict_categories c ON c.id = i.category_id
      WHERE c.code = 'project_set' AND i.id = ?
    `).get(id);
    return s ? setRowToObject(s) : null;
  }

  function getProjectSetWithProjectCount(id) {
    const set = getProjectSet(id);
    if (!set) return null;
    const c = db.prepare("SELECT COUNT(*) as c FROM projects WHERE project_set_id = ?").get(id).c;
    return { ...set, projectCount: c };
  }

  function listProjectSetsWithCounts() {
    const sets = listProjectSets();
    return sets.map((s) => {
      const c = db.prepare("SELECT COUNT(*) as c FROM projects WHERE project_set_id = ?").get(s.id).c;
      return { ...s, projectCount: c };
    });
  }

  return {
    listProjectSets,
    getProjectSet,
    getProjectSetWithProjectCount,
    listProjectSetsWithCounts,
  };
}
