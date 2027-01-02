import { createDataAccess } from "../lib/data.js";

export const name = "update_customer_notes";
export const description = "批量编辑客户备注内容（全量替换；富文本 HTML 或纯文本均可）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["items"],
  properties: {
    items: {
      type: "array",
      description: "备注列表（最多 50 条），每项含 customerId + noteId + content",
      items: {
        type: "object",
        required: ["customerId", "noteId", "content"],
        properties: {
          customerId: { type: "string", description: "客户 ID" },
          noteId: { type: "string", description: "备注 ID" },
          content: { type: "string", description: "新的备注内容（富文本 HTML 或纯文本；不可全空白）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多更新 50 条客户备注");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.customerId || !it.noteId) throw new Error("缺少客户 ID 或备注 ID");
      const n = data.updateCustomerNote(it.customerId, it.noteId, { content: it.content });
      ok.push(n);
    } catch (e) {
      fail.push({ index: i + 1, id: it?.noteId || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) lines.push(`已更新：${ok.map((n) => n.id).join("、")}`);
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [备注ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
