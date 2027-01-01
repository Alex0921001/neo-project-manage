import { createDataAccess } from "../lib/data.js";

export const name = "create_dict_categories";
export const description = "批量新增字典分类（一次可建多个；任一名称重复或校验失败则整体回滚）";
export const parameters = {
  type: "object",
  required: ["items"],
  properties: {
    items: {
      type: "array",
      description: "分类列表（最多 50 个）",
      items: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", description: "分类名称（最多 20 字符，全局唯一）" },
          remark: { type: "string", description: "备注（可选）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多创建 50 个分类");
  const created = data.createDictCategories(
    input.items.map((it) => ({ name: it.name, remark: it.remark }))
  );
  const lines = created.map((c) => `- ${c.name} [code: ${c.code}] [ID: ${c.id}]`);
  return { content: [{ type: "text", text: `已创建 ${created.length} 个字典分类：\n${lines.join("\n")}` }] };
}
