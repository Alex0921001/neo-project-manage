import { createDataAccess } from "../lib/data.js";

export const name = "update_projects";
export const description = "批量编辑项目信息（每项含 id + 可改字段 name/description/members/planStart/planEnd/status/projectSetId/archived/pinned/customerIds）。传哪个改哪个；customerIds 传数组即全量覆盖关联。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["items"],
  properties: {
    items: {
      type: "array",
      description: "项目列表（最多 50 个），每项含 id（必填）+ 可改字段",
      items: {
        type: "object",
        required: ["id"],
        properties: {
          id: { type: "string", description: "项目 ID" },
          name: { type: "string", description: "项目名称（最多 20 个字符）" },
          description: { type: "string", description: "描述" },
          members: { type: "array", items: { type: "string" }, description: "成员列表" },
          planStart: { type: "string", description: "计划开始日期（YYYY-MM-DD）" },
          planEnd: { type: "string", description: "计划结束日期（YYYY-MM-DD）" },
          status: { type: "string", enum: ["预开始", "待开始", "进行中", "预结束", "已完成", "已取消"], description: "状态" },
          projectSetId: { type: "string", description: "归属项目集 ID（空字符串表示未归类）" },
          archived: { type: "boolean", description: "是否归档（true=归档，false=取消归档）" },
          pinned: { type: "boolean", description: "是否收藏（true=收藏置顶，false=取消收藏）" },
          customerIds: { type: "array", items: { type: "string" }, description: "关联客户 ID 列表（全量覆盖；传空数组=清空关联；不传=不改动）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多更新 50 个项目");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.id) throw new Error("缺少项目 ID");
      const p = data.updateProject(it.id, it);
      if (!p) throw new Error(`项目 ${it.id} 不存在`);
      if (Array.isArray(it.customerIds)) data.setProjectCustomers(it.id, it.customerIds);
      ok.push(p);
    } catch (e) {
      fail.push({ index: i + 1, id: it?.id || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) {
    lines.push("成功：");
    for (const p of ok) lines.push(`  - 「${p.name}」[ID: ${p.id}] 状态: ${p.status}`);
  }
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
