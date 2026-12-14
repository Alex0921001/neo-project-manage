import { createDataAccess } from "../lib/data.js";

export const name = "list_customers";
export const description = "列出客户（全量，不分页；可按关键词模糊匹配客户名称/英文名/行业），含文件数、备注数、项目数统计";
export const parameters = {
  type: "object",
  properties: {
    keyword: { type: "string", description: "关键词（可选，匹配客户名称/英文名/行业）" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const list = data.listCustomers({ keyword: input.keyword || "" });
  if (list.length === 0) return { content: [{ type: "text", text: "暂无客户" }] };
  const lines = list.map((c) => {
    const en = c.enName ? ` (${c.enName})` : "";
    const ind = c.industry ? ` [行业: ${c.industry}]` : "";
    return `🏢 ${c.name}${en}${ind} [文件: ${c.fileCount}] [备注: ${c.noteCount}] [项目: ${c.projectCount}] [创建: ${c.createdAt.slice(0, 10)}] [ID: ${c.id}]`;
  });
  return { content: [{ type: "text", text: `共 ${list.length} 个客户\n${lines.join("\n")}` }] };
}