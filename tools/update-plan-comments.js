import { createDataAccess } from "../lib/data.js";

export const name = "update_plan_comments";
export const description = "批量编辑方案评论内容（更新后保留「已编辑」标记，全量审计）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["projectId", "items"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
    items: {
      type: "array",
      description: "评论列表（最多 50 条），每项含 commentId + content",
      items: {
        type: "object",
        required: ["commentId", "content"],
        properties: {
          commentId: { type: "string", description: "评论 ID（get_plan 返回的评论列表中）" },
          content: { type: "string", description: "新的评论内容" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多编辑 50 条方案评论");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.commentId) throw new Error("缺少评论 ID");
      const c = data.updateComment(input.projectId, it.commentId, it.content);
      ok.push(c);
    } catch (e) {
      fail.push({ index: i + 1, id: it?.commentId || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) lines.push(`已编辑：${ok.map((c) => c.id).join("、")}`);
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [评论ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
