import { createDataAccess } from "../lib/data.js";

export const name = "add_plan_comments";
export const description = "批量给方案添加评论（纯文本，任何状态均可评论）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["projectId", "items"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
    items: {
      type: "array",
      description: "评论列表（最多 50 条），每项含 planId + content",
      items: {
        type: "object",
        required: ["planId", "content"],
        properties: {
          planId: { type: "string", description: "方案 ID" },
          content: { type: "string", description: "评论内容" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多添加 50 条方案评论");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.planId) throw new Error("缺少方案 ID");
      const c = data.addPlanComment(input.projectId, it.planId, it.content);
      ok.push(c);
    } catch (e) {
      fail.push({ index: i + 1, id: it?.planId || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) lines.push(`已添加：${ok.map((c) => c.id).join("、")}`);
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [方案ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
