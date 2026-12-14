import { createDataAccess } from "../lib/data.js";

export const name = "list_customer_notes";
export const description = "列出客户备注（原文返回，保留换行与空格）";
export const parameters = {
  type: "object",
  required: ["customerId"],
  properties: {
    customerId: { type: "string", description: "客户 ID" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const list = data.listCustomerNotes(input.customerId);
  if (list.length === 0) return { content: [{ type: "text", text: "该客户暂无备注" }] };
  const lines = list.map((n, i) => `--- 备注 ${i + 1} [ID: ${n.id}] [${n.createdAt.slice(0, 10)}] ---\n${n.content}`);
  return { content: [{ type: "text", text: `共 ${list.length} 条备注\n\n${lines.join("\n\n")}` }] };
}