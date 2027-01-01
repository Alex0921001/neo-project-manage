import { createDataAccess } from "../lib/data.js";

export const name = "update_dict_categories";
export const description = "批量修改字典分类（改名/备注；code 不可改；整体事务，任一失败回滚）";
export const parameters = {
  type: "object",
  required: ["items"],
  properties: {
    items: {
      type: "array",
      description: "修改列表（最多 50 个），每项含 id",
      items: {
        type: "object",
        required: ["id"],
        properties: {
          id: { type: "string", description: "分类 ID" },
          name: { type: "string", description: "新名称（可选）" },
          remark: { type: "string", description: "新备注（可选，传空字符串清空）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多修改 50 个分类");
  const updated = data.updateDictCategories(
    input.items.map((it) => ({ id: it.id, name: it.name, remark: it.remark }))
  );
  const lines = updated.map((c) => `- ${c.name} [code: ${c.code}] [ID: ${c.id}]`);
  return { content: [{ type: "text", text: `已更新 ${updated.length} 个字典分类：\n${lines.join("\n")}` }] };
}
