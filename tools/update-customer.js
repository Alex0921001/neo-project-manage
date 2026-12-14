import { createDataAccess } from "../lib/data.js";

export const name = "update_customer";
export const description = "编辑客户信息（名称、英文名称、客户行业；未传的字段保持原值）";
export const parameters = {
  type: "object",
  required: ["customerId"],
  properties: {
    customerId: { type: "string", description: "客户 ID" },
    name: { type: "string", description: "客户名称（改名时不可与其他客户重名）" },
    enName: { type: "string", description: "英文名称" },
    industry: { type: "string", description: "客户行业" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const c = data.updateCustomer(input.customerId, { name: input.name, enName: input.enName, industry: input.industry });
  return { content: [{ type: "text", text: `已更新客户「${c.name}」[ID: ${c.id}]` }] };
}