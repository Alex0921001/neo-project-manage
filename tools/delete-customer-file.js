import { createDataAccess } from "../lib/data.js";

export const name = "delete_customer_file";
export const description = "删除客户的文件登记（只删登记记录，不动磁盘上的文件）";
export const parameters = {
  type: "object",
  required: ["customerId", "fileId"],
  properties: {
    customerId: { type: "string", description: "客户 ID" },
    fileId: { type: "string", description: "文件登记 ID" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  data.deleteCustomerFile(input.customerId, input.fileId);
  return { content: [{ type: "text", text: `已删除文件登记 ${input.fileId}` }] };
}