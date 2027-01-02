import { createDataAccess } from "../lib/data.js";

export const name = "create_projects";
export const description = "批量创建项目（最多 50 个）。每项字段同单个建项目：名称/描述/成员/计划起止/状态/归属项目集/关联客户。逐条独立：单条失败不影响其他条，返回成功/失败清单及原因。";
export const parameters = {
  type: "object",
  required: ["items"],
  properties: {
    items: {
      type: "array",
      description: "项目列表（最多 50 个）",
      items: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", description: "项目名称（必填，最多 20 个字符）" },
          description: { type: "string", description: "描述" },
          members: { type: "array", items: { type: "string" }, description: "成员列表" },
          planStart: { type: "string", description: "计划开始日期（YYYY-MM-DD）" },
          planEnd: { type: "string", description: "计划结束日期（YYYY-MM-DD）" },
          status: { type: "string", enum: ["预开始", "待开始", "进行中", "预结束", "已完成", "已取消"], description: "状态，默认待开始" },
          projectSetId: { type: "string", description: "归属项目集 ID（可空）" },
          customerIds: { type: "array", items: { type: "string" }, description: "关联客户 ID 列表（可选）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多创建 50 个项目");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !String(it.name || "").trim()) throw new Error("缺少项目名称");
      const p = data.createProject(it);
      if (Array.isArray(it.customerIds) && it.customerIds.length) data.setProjectCustomers(p.id, it.customerIds);
      ok.push(p);
    } catch (e) {
      fail.push({ index: i + 1, name: it?.name || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) {
    lines.push("成功：");
    for (const p of ok) lines.push(`  - 「${p.name}」[ID: ${p.id}] 状态: ${p.status}`);
  }
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 ${f.name || ""}：${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
