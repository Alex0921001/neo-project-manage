import { createDataAccess } from "../lib/data.js";

export const name = "get_project_customers";
export const description = "查询项目关联的客户列表";
export const parameters = {
  type: "object",
  required: ["projectId"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const list = data.listProjectCustomers(input.projectId);
  if (list.length === 0) return { content: [{ type: "text", text: "该项目未关联客户" }] };
  const lines = list.map((c) => `🏢 ${c.name}${c.enName ? ` (${c.enName})` : ""}${c.industry ? ` [行业: ${c.industry}]` : ""} [ID: ${c.id}]`);
  return { content: [{ type: "text", text: `共 ${list.length} 个客户\n${lines.join("\n")}` }] };
}