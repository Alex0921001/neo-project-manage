import { createDataAccess } from "../lib/data.js";

export const name = "rename_verification_categories";
export const description = "批量重命名验证分类（自动同步该分类下所有验证项的 category）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["projectId", "items"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
    items: {
      type: "array",
      description: "分类列表（最多 50 个），每项含 id + name",
      items: {
        type: "object",
        required: ["id", "name"],
        properties: {
          id: { type: "string", description: "分类 ID" },
          name: { type: "string", description: "新分类名称（≤20 字，同项目内不可重名）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多重命名 50 个验证分类");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.id) throw new Error("缺少分类 ID");
      const cat = data.renameVerificationCategory(input.projectId, it.id, it.name);
      ok.push(cat);
    } catch (e) {
      fail.push({ index: i + 1, id: it?.id || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) {
    lines.push("成功（该分类下验证项已同步更新）：");
    for (const c of ok) lines.push(`  - 「${c.name}」[ID: ${c.id}]`);
  }
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
