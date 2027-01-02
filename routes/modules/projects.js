/**
 * 项目 CRUD：/api/projects/*
 */
export function registerProjectsRoutes(app, data) {
  app.get("/api/projects", (c) => {
    const projectSetId = c.req.query("projectSetId");
    const keyword = c.req.query("keyword") || "";
    const status = c.req.query("status") || undefined;
    try {
      const projects = data.listProjects(
        projectSetId !== undefined ? projectSetId : undefined,
        keyword,
        status
      );
      return c.json({ ok: true, data: projects });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.get("/api/projects/:id", (c) => {
    try {
      // slim overview: project fields + stats only (tab data goes through dedicated endpoints)
      const project = data.getProjectOverview(c.req.param("id"));
      if (!project) return c.json({ ok: false, error: "项目不存在" }, 404);
      // 关联客户随详情一并返回：表单编辑时需要回显已选客户，
      // 只给 customerIds 供多选绑定，customers 给展示用
      const customers = data.listProjectCustomers(project.id);
      // 关联代码仓库：同客户，只给 codeRepoIds 供多选绑定，codeRepos 给展示用
      const codeRepos = data.listProjectCodeRepos(project.id);
      return c.json({ ok: true, data: { ...project, customers, customerIds: customers.map((x) => x.id), codeRepos, codeRepoIds: codeRepos.map((x) => x.id) } });
    } catch (e) {
      // 短前缀多候选等解析错误：400 带候选提示
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

 // S12：项目总结（与 summarize-project 工具同源，数据来自 data.summarizeProject）
  // project stats (lightweight): refresh counters after tab data changes
  app.get("/api/projects/:id/stats", (c) => {
    try {
      const overview = data.getProjectOverview(c.req.param("id"));
      if (!overview) return c.json({ ok: false, error: "项目不存在" }, 404);
      return c.json({ ok: true, data: overview.stats });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  // graph preview: aggregated minimal fields for the mind map canvas
  app.get("/api/projects/:id/graph", (c) => {
    try {
      const graph = data.getProjectGraph(c.req.param("id"));
      if (!graph) return c.json({ ok: false, error: "项目不存在" }, 404);
      return c.json({ ok: true, data: graph });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.get("/api/projects/:id/summary", (c) => {
    try {
      const summary = data.summarizeProject(c.req.param("id"));
      if (!summary) return c.json({ ok: false, error: "项目不存在" }, 404);
      return c.json({ ok: true, data: summary });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

 // 一键周报/阶段总结（body: { range, startDate?, endDate? }，返回 Markdown + 区间）
  app.post("/api/projects/:id/report", async (c) => {
    try {
      const body = await c.req.json();
      const report = data.generateReport(c.req.param("id"), body || {});
      return c.json({ ok: true, data: report });
    } catch (e) {
      if (e.message.includes("不存在")) return c.json({ ok: false, error: e.message }, 404);
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

 // 项目级风险规则配置（齿轮弹窗 / Agent 工具读改写）
  app.get("/api/projects/:id/risk-config", (c) => {
    try {
      const cfg = data.getRiskConfig(c.req.param("id"));
      if (!cfg) return c.json({ ok: false, error: "项目不存在" }, 404);
      return c.json({ ok: true, data: cfg });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.put("/api/projects/:id/risk-config", async (c) => {
    const body = await c.req.json();
    try {
      const cfg = data.updateRiskConfig(c.req.param("id"), body?.rules);
      if (!cfg) return c.json({ ok: false, error: "项目不存在" }, 404);
      return c.json({ ok: true, data: cfg });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

 // S14：历史总结列表（data.getProjectSummaries 倒序取最近 N 条，供前端时间线）
  // P1-1：limit 仅接受正整数，非法（缺失/NaN/小数/负数）退回默认 10，避免 data 层抛错裸 500
  // P2-1：不再前置 getProject 全量查询，存在性由 data 层轻量 SELECT 检查并抛「项目不存在」
  app.get("/api/projects/:id/summaries", (c) => {
    try {
      const rawLimit = Number(c.req.query("limit"));
      const limit = Number.isInteger(rawLimit) && rawLimit >= 1 ? rawLimit : 10;
      return c.json({ ok: true, data: data.getProjectSummaries(c.req.param("id"), limit) });
    } catch (e) {
      // 项目不存在 → 404（与 GET /api/projects/:id 语义一致），其余错误 → 400
      if (e.message.includes("不存在")) return c.json({ ok: false, error: e.message }, 404);
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.post("/api/projects", async (c) => {
    const body = await c.req.json();
    try {
      const project = data.createProject(body);
      // 客户关联：body.customerIds 为数组时一并写入（前端表单一次提交完成）
      if (Array.isArray(body.customerIds)) data.setProjectCustomers(project.id, body.customerIds);
      // 代码仓库关联：同样随表单一次提交
      if (Array.isArray(body.codeRepoIds)) data.setProjectCodeRepos(project.id, body.codeRepoIds);
      return c.json({ ok: true, data: project });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.put("/api/projects/:id", async (c) => {
    const body = await c.req.json();
    try {
      const project = data.updateProject(c.req.param("id"), body);
      if (!project) return c.json({ ok: false, error: "项目不存在" }, 404);
      // 只改传了的；不传保持原有关联
      if (Array.isArray(body.customerIds)) data.setProjectCustomers(c.req.param("id"), body.customerIds);
      if (Array.isArray(body.codeRepoIds)) data.setProjectCodeRepos(c.req.param("id"), body.codeRepoIds);
      return c.json({ ok: true, data: project });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.delete("/api/projects/:id", (c) => {
    try {
      data.deleteProject(c.req.param("id"));
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  /** 复制项目：以源项目为模板创建新项目，body.copy 控制复制哪些内容 */
  app.post("/api/projects/:id/copy", async (c) => {
    const body = await c.req.json();
    try {
      const result = data.copyProject(c.req.param("id"), body);
      // 复制时选中的代码仓库关联跟着新项目一起写入
      if (Array.isArray(body?.codeRepoIds) && result?.project?.id) {
        data.setProjectCodeRepos(result.project.id, body.codeRepoIds);
      }
      return c.json({ ok: true, data: result });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });
}