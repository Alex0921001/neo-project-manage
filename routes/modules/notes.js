/**
 * 项目备注 CRUD：/api/projects/:projectId/notes/*
 */
export function registerNotesRoutes(app, data) {
  // 备注列表（备注 tab 数据接口）：按创建时间倒序
  app.get("/api/projects/:projectId/notes", (c) => {
    try {
      const projectId = c.req.param("projectId");
      const overview = data.getProjectOverview(projectId);
      if (!overview) return c.json({ ok: false, error: "项目不存在" }, 404);
      return c.json({ ok: true, data: data.listNotes(projectId) });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.post("/api/projects/:projectId/notes", async (c) => {
    try {
      const body = await c.req.json();
      const note = data.createNote(c.req.param("projectId"), body);
      return c.json({ ok: true, data: note });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.put("/api/projects/:projectId/notes/:noteId", async (c) => {
    try {
      const body = await c.req.json();
      const note = data.updateNote(c.req.param("projectId"), c.req.param("noteId"), body);
      return c.json({ ok: true, data: note });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.delete("/api/projects/:projectId/notes/:noteId", (c) => {
    try {
      data.deleteNote(c.req.param("projectId"), c.req.param("noteId"));
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });
}