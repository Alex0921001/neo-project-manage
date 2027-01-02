import { createDataAccess } from "../lib/data.js";

export const name = "create_customers";
export const description = "批量新建客户（名称必填且唯一，英文名称与行业可选）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["items"],
  properties: {
    items: {
      type: "array",
      description: "客户列表（最多 50 个）",
      items: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", description: "客户名称（必填，最多 50 字，不可重名）" },
          enName: { type: "string", description: "英文名称（可选）" },
          industry: { type: "string", description: "客户行业（可选）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多创建 50 个客户");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      const c = data.createCustomer({ name: it?.name, enName: it?.enName, industry: it?.industry });
      ok.push(c);
    } catch (e) {
      fail.push({ index: i + 1, name: it?.name || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) {
    lines.push("成功：");
    for (const c of ok) lines.push(`  - 「${c.name}」[ID: ${c.id}]`);
  }
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 ${f.name}：${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
