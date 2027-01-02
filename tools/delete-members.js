import { createDataAccess } from "../lib/data.js";

export const name = "delete_members";
export const description = "批量删除成员（仅删除全局名录，不影响历史项目/任务中已引用的名字）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["items"],
  properties: {
    items: {
      type: "array",
      description: "待删成员列表（最多 50 个），每项含 id",
      items: {
        type: "object",
        required: ["id"],
        properties: {
          id: { type: "string", description: "成员 ID" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多删除 50 个成员");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.id) throw new Error("缺少成员 ID");
      data.deleteMember(it.id);
      ok.push(it.id);
    } catch (e) {
      fail.push({ index: i + 1, id: it?.id || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) lines.push(`已删除：${ok.join("、")}`);
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
