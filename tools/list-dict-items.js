import { createDataAccess } from "../lib/data.js";

export const name = "list_dict_items";
export const description = "列出某个字典分类下的明细（含名称、值、启停用、引用数）；传 categoryId 或 categoryCode（如 project_set）";
export const parameters = {
  type: "object",
  properties: {
    categoryId: { type: "string", description: "分类 ID（与 categoryCode 二选一）" },
    categoryCode: { type: "string", description: "分类 code（如 project_set）" },
    keyword: { type: "string", description: "按名称/值/备注模糊筛选（可选）" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  let categoryId = input.categoryId;
  if (!categoryId) {
    if (!input.categoryCode) throw new Error("需传 categoryId 或 categoryCode");
    const cat = data.getDictCategoryByCode(input.categoryCode);
    if (!cat) throw new Error(`分类 code=${input.categoryCode} 不存在`);
    categoryId = cat.id;
  }
  const items = data.listDictItems(categoryId, { keyword: input.keyword || "" });
  if (!items.length) return { content: [{ type: "text", text: "该分类下暂无明细" }] };
  const lines = items.map((i) => {
    const extra = [];
    extra.push(i.enabled ? "启用" : "停用");
    if (i.refCount > 0) extra.push(`引用: ${i.refCount}`);
    if (i.remark) extra.push(`备注: ${i.remark}`);
    return `- ${i.name} = ${i.value}（${extra.join("，")}）[ID: ${i.id}]`;
  });
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
