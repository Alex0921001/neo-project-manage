/**
 * 数据导入导出：/api/data/*
 * - POST /api/data/export { parts: [...] } → { filename, base64, manifest }
 * - POST /api/data/import { base64, kb: "auto"|"use"|"skip" } → 导入结果或 needKbRoot
 */
export function registerTransferRoutes(app, data) {
  app.post("/api/data/export", async (c) => {
    let body;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ ok: false, error: "请求体不是合法 JSON" }, 400);
    }
    try {
      const r = data.exportBundle(body?.parts);
      return c.json({
        ok: true,
        data: { filename: r.filename, base64: r.buffer.toString("base64"), manifest: r.manifest },
      });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });

  app.post("/api/data/import", async (c) => {
    let body;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ ok: false, error: "请求体不是合法 JSON" }, 400);
    }
    try {
      if (!body?.base64) throw new Error("缺少导入文件内容");
      const buf = Buffer.from(String(body.base64), "base64");
      const res = data.importBundle(buf, { kbMode: body.kb });
      return c.json({ ok: true, data: res });
    } catch (e) {
      return c.json({ ok: false, error: e.message }, 400);
    }
  });
}
