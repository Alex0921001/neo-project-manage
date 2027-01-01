import { createDataAccess } from "../lib/data.js";

export const name = "delete_dict_items";
export const description = "批量删除字典明细（project_set 明细下还有项目时拒绝删除；整体事务，任一失败回滚）";
export const parameters = {
  type: "object",
  required: ["ids"],
  properties: {
    ids: {
      type: "array",
      items: { type: "string" },
      description: "明细 ID 列表（最多 50 个）",
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.ids) || input.ids.length === 0) throw new Error("ids 不能为空");
  if (input.ids.length > 50) throw new Error("单次最多删除 50 条明细");
  const n = data.deleteDictItems(input.ids);
  return { content: [{ type: "text", text: `已删除 ${n} 条字典明细` }] };
}
