/**
 * 项目集读取：/api/project-sets/*
 * 数据来自通用字典内置分类 project_set（明细 id 即 project_set_id），
 * 增删改统一走字典管理 /api/dicts/*。
 */
export function registerProjectSetsRoutes(app, data) {
  app.get("/api/project-sets", (c) => {
    const sets = data.listProjectSetsWithCounts();
    return c.json({ ok: true, data: sets });
  });
}
