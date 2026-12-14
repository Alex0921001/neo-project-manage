import { createDataAccess } from "../lib/data.js";

export const name = "add_customer_files";
export const description = "批量为客户登记文件（≤50 个；事务整体回滚，任一条失败则全部不写入）";
export const parameters = {
  type: "object",
  required: ["customerId", "items"],
  properties: {
    customerId: { type: "string", description: "客户 ID" },
    items: {
      type: "array",
      description: "文件列表",
      items: {
        type: "object",
        required: ["path"],
        properties: {
          path: { type: "string", description: "文件完整路径" },
          name: { type: "string", description: "显示名称（可选）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const list = data.addCustomerFiles(input.customerId, input.items);
  return { content: [{ type: "text", text: `已登记 ${list.length} 个文件：${list.map((f) => f.name).join("、")}` }] };
}