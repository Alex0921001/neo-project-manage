import { createDataAccess } from "../lib/data.js";

export const name = "delete_customers";
export const description = "批量删除客户；被项目引用时禁止删除（归档项目也算引用），需先解除项目关联或删除项目。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["items"],
  properties: {
    items: {
      type: "array",
      description: "待删客户列表（最多 50 个），每项含 customerId",
      items: {
        type: "object",
        required: ["customerId"],
        properties: {
          customerId: { type: "string", description: "客户 ID" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多删除 50 个客户");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.customerId) throw new Error("缺少客户 ID");
      data.deleteCustomer(it.customerId);
      ok.push(it.customerId);
    } catch (e) {
      fail.push({ index: i + 1, id: it?.customerId || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) lines.push(`已删除：${ok.join("、")}`);
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
