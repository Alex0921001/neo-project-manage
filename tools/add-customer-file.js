import { createDataAccess } from "../lib/data.js";

export const name = "add_customer_file";
export const description = "为客户登记一个文件（只登记路径与元信息，不复制/上传文件本体）";
export const parameters = {
  type: "object",
  required: ["customerId", "path"],
  properties: {
    customerId: { type: "string", description: "客户 ID" },
    path: { type: "string", description: "文件在本机的完整路径" },
    name: { type: "string", description: "显示名称（可选，默认取文件名）" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const f = data.addCustomerFile(input.customerId, { path: input.path, name: input.name });
  return { content: [{ type: "text", text: `已登记文件「${f.name}」[ID: ${f.id}]` }] };
}