import { createDataAccess } from "../lib/data.js";

export const name = "delete_customer_note";
export const description = "删除客户备注";
export const parameters = {
  type: "object",
  required: ["customerId", "noteId"],
  properties: {
    customerId: { type: "string", description: "客户 ID" },
    noteId: { type: "string", description: "备注 ID" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  data.deleteCustomerNote(input.customerId, input.noteId);
  return { content: [{ type: "text", text: `已删除客户备注 ${input.noteId}` }] };
}