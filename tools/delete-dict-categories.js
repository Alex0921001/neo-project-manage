import { createDataAccess } from "../lib/data.js";

export const name = "delete_dict_categories";
export const description = "批量删除字典分类（内置分类不可删；分类下还有明细时拒绝；整体事务，任一失败回滚）";
export const parameters = {
  type: "object",
  required: ["ids"],
  properties: {
    ids: {
      type: "array",
      items: { type: "string" },
      description: "分类 ID 列表（最多 50 个）",
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.ids) || input.ids.length === 0) throw new Error("ids 不能为空");
  if (input.ids.length > 50) throw new Error("单次最多删除 50 个分类");
  const n = data.deleteDictCategories(input.ids);
  return { content: [{ type: "text", text: `已删除 ${n} 个字典分类` }] };
}
