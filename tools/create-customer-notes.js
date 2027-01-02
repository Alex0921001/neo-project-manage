import { createDataAccess } from "../lib/data.js";

export const name = "create_customer_notes";
export const description = "批量为客户添加备注（富文本 HTML，支持图片；纯文本也可）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["items"],
  properties: {
    items: {
      type: "array",
      description: "备注列表（最多 50 条），每项含 customerId + content",
      items: {
        type: "object",
        required: ["customerId", "content"],
        properties: {
          customerId: { type: "string", description: "客户 ID" },
          content: { type: "string", description: "备注内容（富文本 HTML 或纯文本；不可全空白）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多添加 50 条客户备注");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.customerId) throw new Error("缺少客户 ID");
      const n = data.createCustomerNote(it.customerId, { content: it.content });
      ok.push(n);
    } catch (e) {
      fail.push({ index: i + 1, id: it?.customerId || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) lines.push(`已添加：${ok.map((n) => n.id).join("、")}`);
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [客户ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
