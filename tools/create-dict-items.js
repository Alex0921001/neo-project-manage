import { createDataAccess } from "../lib/data.js";

export const name = "create_dict_items";
export const description = "批量新增字典明细（每项含 name 与 value；同分类内 name、value 唯一；整体事务，任一失败回滚）";
export const parameters = {
  type: "object",
  required: ["items"],
  properties: {
    items: {
      type: "array",
      description: "明细列表（最多 50 个）；每项用 categoryId 或 categoryCode 指定分类",
      items: {
        type: "object",
        required: ["name", "value"],
        properties: {
          categoryId: { type: "string", description: "分类 ID（与 categoryCode 二选一）" },
          categoryCode: { type: "string", description: "分类 code（如 project_set）" },
          name: { type: "string", description: "明细名称（最多 20 字符）" },
          value: { type: "string", description: "明细值（最多 50 字符，创建后不可修改）" },
          remark: { type: "string", description: "备注（可选）" },
          enabled: { type: "boolean", description: "是否启用（默认 true）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多创建 50 条明细");
  const payload = input.items.map((it) => {
    let categoryId = it.categoryId;
    if (!categoryId) {
      if (!it.categoryCode) throw new Error("每条明细需传 categoryId 或 categoryCode");
      const cat = data.getDictCategoryByCode(it.categoryCode);
      if (!cat) throw new Error(`分类 code=${it.categoryCode} 不存在`);
      categoryId = cat.id;
    }
    return {
      categoryId,
      name: it.name,
      value: it.value,
      remark: it.remark,
      enabled: it.enabled,
    };
  });
  const created = data.createDictItems(payload);
  const lines = created.map((i) => `- ${i.name} = ${i.value} [ID: ${i.id}]`);
  return { content: [{ type: "text", text: `已创建 ${created.length} 条字典明细：\n${lines.join("\n")}` }] };
}
