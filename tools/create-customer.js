import { createDataAccess } from "../lib/data.js";

export const name = "create_customer";
export const description = "新建客户（名称必填且唯一，英文名称与行业可选）";
export const parameters = {
  type: "object",
  required: ["name"],
  properties: {
    name: { type: "string", description: "客户名称（必填，最多 50 字，不可重名）" },
    enName: { type: "string", description: "英文名称（可选）" },
    industry: { type: "string", description: "客户行业（可选）" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const c = data.createCustomer({ name: input.name, enName: input.enName, industry: input.industry });
  return { content: [{ type: "text", text: `已创建客户「${c.name}」[ID: ${c.id}]` }] };
}