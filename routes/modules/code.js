/**
 * 代码管理路由：/api/code/repos/*
 *
 * 覆盖：仓库登记 CRUD、仓库命令 CRUD 与执行、git 提交树与提交、
 * 项目 / 客户与代码仓库的关联读写。
 * 不提供 MCP 工具。
 */
export function registerCodeRoutes(app, data) {
  const fail = (c, e) => c.json({ ok: false, error: e?.message || "操作失败" }, 400);

  // ===== 仓库登记 =====

  app.get("/api/code/repos", (c) => {
    try {
      return c.json({ ok: true, data: data.listCodeRepos() });
    } catch (e) {
      return fail(c, e);
    }
  });

  /** 批量登记：body { items: [{ alias, path, projectSetId, projectIds, customerIds, remark }] } */
  app.post("/api/code/repos", async (c) => {
    try {
      const body = await c.req.json();
      return c.json({ ok: true, data: data.createCodeRepos(body?.items) });
    } catch (e) {
      return fail(c, e);
    }
  });

  app.put("/api/code/repos/:id", async (c) => {
    try {
      const body = await c.req.json();
      return c.json({ ok: true, data: data.updateCodeRepo(c.req.param("id"), body || {}) });
    } catch (e) {
      return fail(c, e);
    }
  });

  app.delete("/api/code/repos/:id", (c) => {
    try {
      data.deleteCodeRepo(c.req.param("id"));
      return c.json({ ok: true });
    } catch (e) {
      return fail(c, e);
    }
  });

  /** 使用 VS Code 打开仓库目录 */
  app.post("/api/code/repos/:id/open-vscode", async (c) => {
    try {
      return c.json({ ok: true, data: await data.openCodeInVscode(c.req.param("id")) });
    } catch (e) {
      return fail(c, e);
    }
  });

  // ===== 仓库命令 =====

  app.get("/api/code/repos/:id/commands", (c) => {
    try {
      return c.json({ ok: true, data: data.listCodeCommands(c.req.param("id")) });
    } catch (e) {
      return fail(c, e);
    }
  });

  app.post("/api/code/repos/:id/commands", async (c) => {
    try {
      const body = await c.req.json();
      return c.json({ ok: true, data: data.addCodeCommand(c.req.param("id"), body || {}) });
    } catch (e) {
      return fail(c, e);
    }
  });

  app.put("/api/code/repos/:id/commands/:cmdId", async (c) => {
    try {
      const body = await c.req.json();
      return c.json({ ok: true, data: data.updateCodeCommand(c.req.param("id"), c.req.param("cmdId"), body || {}) });
    } catch (e) {
      return fail(c, e);
    }
  });

  app.delete("/api/code/repos/:id/commands/:cmdId", (c) => {
    try {
      data.deleteCodeCommand(c.req.param("id"), c.req.param("cmdId"));
      return c.json({ ok: true });
    } catch (e) {
      return fail(c, e);
    }
  });

  /** 执行命令：body { shell: "cmd" | "powershell" } */
  app.post("/api/code/repos/:id/commands/:cmdId/run", async (c) => {
    try {
      const body = await c.req.json();
      return c.json({ ok: true, data: await data.runCodeCommand(c.req.param("id"), c.req.param("cmdId"), body?.shell) });
    } catch (e) {
      return fail(c, e);
    }
  });

  // ===== Git =====

  app.get("/api/code/repos/:id/git", async (c) => {
    try {
      return c.json({ ok: true, data: await data.getCodeGitLog(c.req.param("id")) });
    } catch (e) {
      return fail(c, e);
    }
  });

  /** 提交当前所有未提交内容：body { message } */
  app.post("/api/code/repos/:id/git/commit", async (c) => {
    try {
      const body = await c.req.json();
      return c.json({ ok: true, data: await data.commitCodeRepo(c.req.param("id"), body?.message) });
    } catch (e) {
      return fail(c, e);
    }
  });

  /** 拉取（git pull） */
  app.post("/api/code/repos/:id/git/pull", async (c) => {
    try {
      return c.json({ ok: true, data: await data.gitPullRepo(c.req.param("id")) });
    } catch (e) {
      return fail(c, e);
    }
  });

  /** 推送（git push） */
  app.post("/api/code/repos/:id/git/push", async (c) => {
    try {
      return c.json({ ok: true, data: await data.gitPushRepo(c.req.param("id")) });
    } catch (e) {
      return fail(c, e);
    }
  });

  /** 分支列表（切换分支下拉用） */
  app.get("/api/code/repos/:id/git/branches", async (c) => {
    try {
      return c.json({ ok: true, data: await data.getCodeGitBranches(c.req.param("id")) });
    } catch (e) {
      return fail(c, e);
    }
  });

  /** 切换分支：body { branch }；有未提交文件时阻断 */
  app.post("/api/code/repos/:id/git/checkout", async (c) => {
    try {
      const body = await c.req.json();
      return c.json({ ok: true, data: await data.switchCodeBranch(c.req.param("id"), body?.branch) });
    } catch (e) {
      return fail(c, e);
    }
  });

  // ===== 项目 / 客户 关联（多对多） =====

  app.get("/api/projects/:projectId/code-repos", (c) => {
    try {
      return c.json({ ok: true, data: data.listProjectCodeRepos(c.req.param("projectId")) });
    } catch (e) {
      return fail(c, e);
    }
  });

  app.put("/api/projects/:projectId/code-repos", async (c) => {
    try {
      const body = await c.req.json();
      return c.json({ ok: true, data: data.setProjectCodeRepos(c.req.param("projectId"), body?.codeRepoIds) });
    } catch (e) {
      return fail(c, e);
    }
  });

  app.get("/api/customers/:customerId/code-repos", (c) => {
    try {
      return c.json({ ok: true, data: data.listCustomerCodeRepos(c.req.param("customerId")) });
    } catch (e) {
      return fail(c, e);
    }
  });

  app.put("/api/customers/:customerId/code-repos", async (c) => {
    try {
      const body = await c.req.json();
      return c.json({ ok: true, data: data.setCustomerCodeRepos(c.req.param("customerId"), body?.codeRepoIds) });
    } catch (e) {
      return fail(c, e);
    }
  });
}
