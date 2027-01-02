import { createDataAccess } from "../lib/data.js";

export const name = "delete_verification_categories";
export const description = "批量删除验证分类（该分类下所有验证项自动归入「通用」组，不删除验证项本身）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["projectId", "items"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
    items: {
      type: "array",
      description: "待删分类列表（最多 50 个），每项含 id",
      items: {
        type: "object",
        required: ["id"],
        properties: {
          id: { type: "string", description: "分类 ID" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多删除 50 个验证分类");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.id) throw new Error("缺少分类 ID");
      data.deleteVerificationCategory(input.projectId, it.id);
      ok.push(it.id);
    } catch (e) {
      fail.push({ index: i + 1, id: it?.id || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条（已删分类下验证项归入「通用」组）`];
  if (ok.length) lines.push(`已删除：${ok.join("、")}`);
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
