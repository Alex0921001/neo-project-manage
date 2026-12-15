import { createDataAccess } from "../lib/data.js";

export const name = "create_customer_note";
export const description = "为客户添加备注（富文本 HTML，支持图片；纯文本也可，换行与空格原样保留）";
export const parameters = {
  type: "object",
  required: ["customerId", "content"],
  properties: {
    customerId: { type: "string", description: "客户 ID" },
    content: { type: "string", description: "备注内容（富文本 HTML 或纯文本；可含 <img src=data:image/...>；不可全空白）" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const n = data.createCustomerNote(input.customerId, { content: input.content });
  return { content: [{ type: "text", text: `已添加客户备注 [ID: ${n.id}]` }] };
}