import { createDataAccess } from "../lib/data.js";

export const name = "create_project";
export const description = "创建项目（名称/描述/成员/计划起止/状态/归属项目集/关联客户）；返回新建项目 ID";
export const parameters = {
  type: "object",
  required: ["name"],
  properties: {
    name: { type: "string", description: "项目名称（必填，最多 20 个字符）" },
    description: { type: "string", description: "描述" },
    members: { type: "array", items: { type: "string" }, description: "成员列表" },
    planStart: { type: "string", description: "计划开始日期（YYYY-MM-DD）" },
    planEnd: { type: "string", description: "计划结束日期（YYYY-MM-DD）" },
    status: { type: "string", enum: ["预开始", "待开始", "进行中", "预结束", "已完成", "已取消"], description: "状态，默认待开始" },
    projectSetId: { type: "string", description: "归属项目集 ID（可空）" },
    customerIds: { type: "array", items: { type: "string" }, description: "关联客户 ID 列表（可选）" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const project = data.createProject(input);
  // 客户关联单独落库（createProject 不处理关联表，保持原有签名不变）
  if (Array.isArray(input.customerIds) && input.customerIds.length) {
    data.setProjectCustomers(project.id, input.customerIds);
  }
  return { content: [{ type: "text", text: `已创建项目「${project.name}」ID: ${project.id} 状态: ${project.status}` }] };
}
