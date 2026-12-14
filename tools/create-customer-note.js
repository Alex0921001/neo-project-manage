import { createDataAccess } from "../lib/data.js";

export const name = "create_customer_note";
export const description = "为客户添加备注（纯文本，保留换行与空格原文）";
export const parameters = {
  type: "object",
  required: ["customerId", "content"],
  properties: {
    customerId: { type: "string", description: "客户 ID" },
    content: { type: "string", description: "备注内容（不可全空白；换行与缩进会原样保存）" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const n = data.createCustomerNote(input.customerId, { content: input.content });
  return { content: [{ type: "text", text: `已添加客户备注 [ID: ${n.id}]` }] };
}