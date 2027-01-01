/**
 * 通用字典 CRUD：/api/dicts/*
 * 分类（dict_categories）+ 明细（dict_items）；静态路径先于 :id 注册
 */
export function registerDictsRoutes(app, data) {
  // ===== 分类 =====
  app.get("/api/dicts/categories", (c) => {
    return c.json({ ok: true, data: data.listDictCategories() });
  });

  app.post("/api/dicts/categories/reorder", async (c) => {
    const body = await c.req.json().catch(() => null);
    try {
      data.reorderDictCategories(body?.ids);
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.post("/api/dicts/categories", async (c) => {
    const body = await c.req.json().catch(() => null);
    try {
      const cat = data.createDictCategory(body || {});
      return c.json({ ok: true, data: cat });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.put("/api/dicts/categories/:id", async (c) => {
    const body = await c.req.json().catch(() => null);
    try {
      const cat = data.updateDictCategory(c.req.param("id"), body || {});
      return c.json({ ok: true, data: cat });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.delete("/api/dicts/categories/:id", (c) => {
    try {
      data.deleteDictCategory(c.req.param("id"));
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  // ===== 明细 =====
  app.get("/api/dicts/items", (c) => {
    const categoryId = c.req.query("categoryId") || "";
    const keyword = c.req.query("keyword") || "";
    try {
      const items = data.listDictItems(categoryId, { keyword });
      return c.json({ ok: true, data: items });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.post("/api/dicts/items/reorder", async (c) => {
    const body = await c.req.json().catch(() => null);
    try {
      data.reorderDictItems(body?.ids);
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.post("/api/dicts/items", async (c) => {
    const body = await c.req.json().catch(() => null);
    try {
      const item = data.createDictItem(body || {});
      return c.json({ ok: true, data: item });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.put("/api/dicts/items/:id", async (c) => {
    const body = await c.req.json().catch(() => null);
    try {
      const item = data.updateDictItem(c.req.param("id"), body || {});
      return c.json({ ok: true, data: item });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.delete("/api/dicts/items/:id", (c) => {
    try {
      data.deleteDictItem(c.req.param("id"));
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });
}
