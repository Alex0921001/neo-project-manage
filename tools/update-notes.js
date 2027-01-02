import { createDataAccess } from "../lib/data.js";

export const name = "update_notes";
export const description = "批量编辑项目备注内容（富文本 HTML，内容不能为空）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["projectId", "items"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
    items: {
      type: "array",
      description: "备注列表（最多 50 条），每项含 noteId + content",
      items: {
        type: "object",
        required: ["noteId", "content"],
        properties: {
          noteId: { type: "string", description: "备注 ID" },
          content: { type: "string", description: "新的备注内容（富文本 HTML，仅图片时视为空）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多更新 50 条备注");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.noteId) throw new Error("缺少备注 ID");
      const note = data.updateNote(input.projectId, it.noteId, { content: it.content });
      ok.push(note);
    } catch (e) {
      fail.push({ index: i + 1, id: it?.noteId || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) lines.push(`已更新：${ok.map((n) => n.id).join("、")}`);
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
