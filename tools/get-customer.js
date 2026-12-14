import { createDataAccess } from "../lib/data.js";

export const name = "get_customer";
export const description = "获取单个客户详情（含文件数、备注数、项目数统计）";
export const parameters = {
  type: "object",
  required: ["customerId"],
  properties: {
    customerId: { type: "string", description: "客户 ID" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const c = data.getCustomer(input.customerId);
  if (!c) throw new Error(`客户 ${input.customerId} 不存在`);
  const lines = [
    `客户：${c.name}`,
    c.enName ? `英文名称：${c.enName}` : null,
    c.industry ? `客户行业：${c.industry}` : null,
    `统计：文件 ${c.fileCount} / 备注 ${c.noteCount} / 项目 ${c.projectCount}`,
    `创建时间：${c.createdAt}`,
    `ID：${c.id}`,
  ].filter(Boolean);
  return { content: [{ type: "text", text: lines.join("\n") }] };
}