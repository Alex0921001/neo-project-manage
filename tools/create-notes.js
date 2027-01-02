import { createDataAccess } from "../lib/data.js";

export const name = "create_notes";
export const description = "给项目批量添加备注（富文本 HTML，内容不能为空）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["projectId", "items"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
    items: {
      type: "array",
      description: "备注列表（最多 50 条）",
      items: {
        type: "object",
        required: ["content"],
        properties: {
          content: { type: "string", description: "备注内容（富文本 HTML，仅图片时视为空）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多添加 50 条备注");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      const note = data.createNote(input.projectId, { content: it?.content });
      ok.push(note);
    } catch (e) {
      fail.push({ index: i + 1, error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) lines.push(`已添加：${ok.map((n) => n.id).join("、")}`);
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条：${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
