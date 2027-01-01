import { createDataAccess } from "../lib/data.js";

export const name = "list_dict_categories";
export const description = "列出全部字典分类（含明细条数、内置标记）；项目集是内置分类 code=project_set";
export const parameters = {
  type: "object",
  properties: {},
};

export async function execute(_input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const cats = data.listDictCategories();
  if (!cats.length) return { content: [{ type: "text", text: "暂无字典分类" }] };
  const lines = cats.map((c) => {
    const extra = [];
    if (c.builtin) extra.push("内置");
    if (c.remark) extra.push(`备注: ${c.remark}`);
    return `- ${c.name} [code: ${c.code}] [明细: ${c.itemCount}]${extra.length ? `（${extra.join("，")}）` : ""} [ID: ${c.id}]`;
  });
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
