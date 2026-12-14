import { createDataAccess } from "../lib/data.js";

export const name = "delete_customer";
export const description = "删除客户；被项目引用时禁止删除（归档项目也算引用），需先解除项目关联或删除项目";
export const parameters = {
  type: "object",
  required: ["customerId"],
  properties: {
    customerId: { type: "string", description: "客户 ID" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  data.deleteCustomer(input.customerId);
  return { content: [{ type: "text", text: `已删除客户 ${input.customerId}` }] };
}