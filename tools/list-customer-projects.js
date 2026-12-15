import { createDataAccess } from "../lib/data.js";

export const name = "list_customer_projects";
export const description = "列出客户关联的项目（按开始时间倒序，含项目集名称、起止时间与状态）";
export const parameters = {
  type: "object",
  required: ["customerId"],
  properties: {
    customerId: { type: "string", description: "客户 ID" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const list = data.listCustomerProjects(input.customerId);
  if (list.length === 0) return { content: [{ type: "text", text: "该客户暂无关联项目" }] };
  const lines = list.map((p) => {
    const range = p.planStart || p.planEnd ? `[计划: ${p.planStart || "-"} ~ ${p.planEnd || "-"}]` : "[计划: 未设置]";
    const arch = p.archived ? " [已归档]" : "";
    const set = p.projectSetName ? ` [项目集: ${p.projectSetName}]` : "";
    return `📁 ${p.name}${arch} [状态: ${p.status}]${set} ${range} [ID: ${p.id}]`;
  });
  return { content: [{ type: "text", text: `共 ${list.length} 个项目\n${lines.join("\n")}` }] };
}