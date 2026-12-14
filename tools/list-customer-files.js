import { createDataAccess } from "../lib/data.js";

export const name = "list_customer_files";
export const description = "列出客户登记的文件（可按文件类型/文件名过滤）";
export const parameters = {
  type: "object",
  required: ["customerId"],
  properties: {
    customerId: { type: "string", description: "客户 ID" },
    ext: { type: "string", description: "文件类型/扩展名（可选，如 pdf、docx）" },
    name: { type: "string", description: "文件名关键词（可选，模糊匹配）" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const list = data.listCustomerFiles(input.customerId, { ext: input.ext || "", name: input.name || "" });
  if (list.length === 0) return { content: [{ type: "text", text: "该客户暂无登记文件" }] };
  const lines = list.map((f) => {
    const size = f.size === null ? "未知" : `${(f.size / 1024).toFixed(1)} KB`;
    return `📄 ${f.name} [类型: ${f.ext || "无扩展名"}] [大小: ${size}] [路径: ${f.path}] [登记: ${f.createdAt.slice(0, 10)}] [ID: ${f.id}]`;
  });
  return { content: [{ type: "text", text: `共 ${list.length} 个文件\n${lines.join("\n")}` }] };
}