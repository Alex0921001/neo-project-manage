import { createDataAccess } from "../lib/data.js";

export const name = "set_project_customers";
export const description = "设置项目关联的客户（全量覆盖语义；传空数组即清空全部关联）";
export const parameters = {
  type: "object",
  required: ["projectId", "customerIds"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
    customerIds: {
      type: "array",
      items: { type: "string" },
      description: "客户 ID 列表（全量覆盖；空数组=清空关联）",
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const list = data.setProjectCustomers(input.projectId, input.customerIds);
  if (list.length === 0) return { content: [{ type: "text", text: "已清空该项目的客户关联" }] };
  return { content: [{ type: "text", text: `已关联 ${list.length} 个客户：${list.map((c) => c.name).join("、")}` }] };
}