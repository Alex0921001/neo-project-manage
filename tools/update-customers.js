import { createDataAccess } from "../lib/data.js";

export const name = "update_customers";
export const description = "批量编辑客户信息（名称、英文名称、客户行业；未传的字段保持原值）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["items"],
  properties: {
    items: {
      type: "array",
      description: "客户列表（最多 50 个），每项含 customerId + 可改字段",
      items: {
        type: "object",
        required: ["customerId"],
        properties: {
          customerId: { type: "string", description: "客户 ID" },
          name: { type: "string", description: "客户名称（改名时不可与其他客户重名）" },
          enName: { type: "string", description: "英文名称" },
          industry: { type: "string", description: "客户行业" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多更新 50 个客户");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.customerId) throw new Error("缺少客户 ID");
      const c = data.updateCustomer(it.customerId, { name: it.name, enName: it.enName, industry: it.industry });
      ok.push(c);
    } catch (e) {
      fail.push({ index: i + 1, id: it?.customerId || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) {
    lines.push("成功：");
    for (const c of ok) lines.push(`  - 「${c.name}」[ID: ${c.id}]`);
  }
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
