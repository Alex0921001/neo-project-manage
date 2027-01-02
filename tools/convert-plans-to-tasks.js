import { createDataAccess } from "../lib/data.js";

export const name = "convert_plans_to_tasks";
export const description = "批量一键转任务：方案标题→任务名、方案内容→任务描述（仅已采纳状态可转；当前项目下创建，默认 P3 不分配成员/日期）；已转过的方案不能重复转换。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["projectId", "items"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
    items: {
      type: "array",
      description: "方案列表（最多 50 个），每项含 planId",
      items: {
        type: "object",
        required: ["planId"],
        properties: {
          planId: { type: "string", description: "方案 ID" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多转化 50 个方案");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.planId) throw new Error("缺少方案 ID");
      const result = data.convertPlanToTask(input.projectId, it.planId);
      ok.push({ planId: it.planId, ...result });
    } catch (e) {
      fail.push({ index: i + 1, id: it?.planId || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) {
    lines.push("成功：");
    for (const o of ok) lines.push(`  - 方案 ${o.planId} → 任务「${o.taskName}」[ID: ${o.taskId}]`);
  }
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [方案ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
