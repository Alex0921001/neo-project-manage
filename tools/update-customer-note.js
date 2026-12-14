import { createDataAccess } from "../lib/data.js";

export const name = "update_customer_note";
export const description = "编辑客户备注内容（全量替换，保留换行与空格原文）";
export const parameters = {
  type: "object",
  required: ["customerId", "noteId", "content"],
  properties: {
    customerId: { type: "string", description: "客户 ID" },
    noteId: { type: "string", description: "备注 ID" },
    content: { type: "string", description: "新的备注内容（不可全空白）" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const n = data.updateCustomerNote(input.customerId, input.noteId, { content: input.content });
  return { content: [{ type: "text", text: `已更新客户备注 [ID: ${n.id}]` }] };
}