import { createDataAccess } from "../lib/data.js";

export const name = "update_dict_items";
export const description = "批量修改字典明细（可改 name / value / remark / enabled；同分类内名称与值唯一；整体事务，任一失败回滚）";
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
          id: { type: "string", description: "明细 ID" },
          name: { type: "string", description: "新名称（可选）" },
          value: { type: "string", description: "新值（可选，同分类内唯一，最多 50 字符）" },
          remark: { type: "string", description: "新备注（可选，传空字符串清空）" },
          enabled: { type: "boolean", description: "启用/停用（可选）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多修改 50 条明细");
  const updated = data.updateDictItems(
    input.items.map((it) => ({ id: it.id, name: it.name, value: it.value, remark: it.remark, enabled: it.enabled }))
  );
  const lines = updated.map((i) => `- ${i.name} = ${i.value}（${i.enabled ? "启用" : "停用"}）[ID: ${i.id}]`);
  return { content: [{ type: "text", text: `已更新 ${updated.length} 条字典明细：\n${lines.join("\n")}` }] };
}
