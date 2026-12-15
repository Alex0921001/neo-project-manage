import { createDataAccess } from "../lib/data.js";

export const name = "update_project";
export const description = "编辑项目信息（名称、描述、成员、时间、状态、归档、收藏、归属项目集、关联客户）";
export const parameters = {
  type: "object",
  required: ["id"],
  properties: {
    id: { type: "string", description: "项目 ID" },
    name: { type: "string", description: "项目名称（最多 20 个字符）" },
    description: { type: "string", description: "描述" },
    members: { type: "array", items: { type: "string" }, description: "成员列表" },
    planStart: { type: "string", description: "计划开始日期（YYYY-MM-DD）" },
    planEnd: { type: "string", description: "计划结束日期（YYYY-MM-DD）" },
    status: { type: "string", enum: ["预开始", "待开始", "进行中", "预结束", "已完成", "已取消"], description: "状态" },
    projectSetId: { type: "string", description: "归属项目集 ID（空字符串表示未归类）" },
    archived: { type: "boolean", description: "是否归档（true=归档，false=取消归档）" },
    pinned: { type: "boolean", description: "是否收藏（true=收藏置顶，false=取消收藏）" },
    customerIds: { type: "array", items: { type: "string" }, description: "关联客户 ID 列表（全量覆盖；传空数组=清空关联；不传=不改动）" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const project = data.updateProject(input.id, input);
  if (!project) throw new Error(`项目 ${input.id} 不存在`);
  // 客户关联全量覆盖；只有显式传了数组才动，没传保持原样
  if (Array.isArray(input.customerIds)) {
    data.setProjectCustomers(input.id, input.customerIds);
  }
  return { content: [{ type: "text", text: `已更新项目「${project.name}」[ID: ${project.id}] 状态: ${project.status}` }] };
}
