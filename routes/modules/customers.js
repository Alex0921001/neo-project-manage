/**
 * 客户管理路由：/api/customers/*
 *
 * 覆盖客户 CRUD、文件登记、备注 CRUD、关联项目查询。
 * 项目侧的客户关联挂在 /api/projects/:projectId/customers。
 */
export function registerCustomersRoutes(app, data, ctx = {}) {
  /** 用宿主资源探文件真实大小（v2 盘外读需授权）；探不到返回 null，不抛错 */
  async function probeSize(filePath) {
    const p = String(filePath || "").trim();
    if (!p) return null;
    const hf = ctx?.hostFs;
    if (!hf || typeof hf.stat !== "function") return null;
    try {
      const st = await hf.stat(p);
      const n = st && (st.size ?? st.bytes ?? st.length);
      return typeof n === "number" && Number.isFinite(n) ? n : null;
    } catch {
      return null;
    }
  }
  // ===== 客户 CRUD =====

  // 列表：全量返回（不分页），keyword 可选
  app.get("/api/customers", (c) => {
    try {
      const keyword = c.req.query("keyword") || "";
      return c.json({ ok: true, data: data.listCustomers({ keyword }) });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.get("/api/customers/:customerId", (c) => {
    try {
      const item = data.getCustomer(c.req.param("customerId"));
      if (!item) return c.json({ ok: false, error: "客户不存在" }, 404);
      return c.json({ ok: true, data: item });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.post("/api/customers", async (c) => {
    try {
      const body = await c.req.json();
      const customer = data.createCustomer(body);
      if (Array.isArray(body?.codeRepoIds)) data.setCustomerCodeRepos(customer.id, body.codeRepoIds);
      return c.json({ ok: true, data: customer });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.put("/api/customers/:customerId", async (c) => {
    try {
      const body = await c.req.json();
      const customer = data.updateCustomer(c.req.param("customerId"), body);
      if (Array.isArray(body?.codeRepoIds)) data.setCustomerCodeRepos(c.req.param("customerId"), body.codeRepoIds);
      return c.json({ ok: true, data: customer });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  // 删除：被项目引用时后端抛错，前端直接展示错误文案
  app.delete("/api/customers/:customerId", (c) => {
    try {
      data.deleteCustomer(c.req.param("customerId"));
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  // ===== 客户文件登记 =====

  app.get("/api/customers/:customerId/files", (c) => {
    try {
      const list = data.listCustomerFiles(c.req.param("customerId"), {
        ext: c.req.query("ext") || "",
        name: c.req.query("name") || "",
      });
      return c.json({ ok: true, data: list });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.post("/api/customers/:customerId/files", async (c) => {
    try {
      const body = await c.req.json();
      const size = await probeSize(body?.path);
      const input = size != null ? { ...body, size } : body;
      return c.json({ ok: true, data: data.addCustomerFile(c.req.param("customerId"), input) });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  /** 批量登记：body { items: [{ path, name? }] }，≤50 条事务整体回滚 */
  app.post("/api/customers/:customerId/files/batch", async (c) => {
    try {
      const body = await c.req.json();
      const items = body?.items;
      const enriched = Array.isArray(items)
        ? await Promise.all(items.map(async (it) => {
            const size = await probeSize(it?.path);
            return size != null ? { ...it, size } : it;
          }))
        : items;
      return c.json({ ok: true, data: data.addCustomerFiles(c.req.param("customerId"), enriched) });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.delete("/api/customers/:customerId/files/:fileId", (c) => {
    try {
      data.deleteCustomerFile(c.req.param("customerId"), c.req.param("fileId"));
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  // ===== 客户备注 =====

  app.get("/api/customers/:customerId/notes", (c) => {
    try {
      return c.json({ ok: true, data: data.listCustomerNotes(c.req.param("customerId")) });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.post("/api/customers/:customerId/notes", async (c) => {
    try {
      const body = await c.req.json();
      return c.json({ ok: true, data: data.createCustomerNote(c.req.param("customerId"), body) });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.put("/api/customers/:customerId/notes/:noteId", async (c) => {
    try {
      const body = await c.req.json();
      return c.json({ ok: true, data: data.updateCustomerNote(c.req.param("customerId"), c.req.param("noteId"), body) });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.delete("/api/customers/:customerId/notes/:noteId", (c) => {
    try {
      data.deleteCustomerNote(c.req.param("customerId"), c.req.param("noteId"));
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  // ===== 客户关联项目（时间轴） =====

  app.get("/api/customers/:customerId/projects", (c) => {
    try {
      return c.json({ ok: true, data: data.listCustomerProjects(c.req.param("customerId")) });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  // ===== 项目侧：读取 / 设置关联客户 =====

  app.get("/api/projects/:projectId/customers", (c) => {
    try {
      return c.json({ ok: true, data: data.listProjectCustomers(c.req.param("projectId")) });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  /** 全量覆盖：body { customerIds: [] }，空数组即清空 */
  app.put("/api/projects/:projectId/customers", async (c) => {
    try {
      const body = await c.req.json();
      return c.json({ ok: true, data: data.setProjectCustomers(c.req.param("projectId"), body?.customerIds) });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });
}
