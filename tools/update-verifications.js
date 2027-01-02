import { createDataAccess } from "../lib/data.js";

export const name = "update_verifications";
export const description = "批量编辑验证卡（每项含 id + 可改字段 name/taskIds/note，传哪个改哪个）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["projectId", "items"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
    items: {
      type: "array",
      description: "验证卡列表（最多 50 个），每项含 id（必填）+ 可改字段",
      items: {
        type: "object",
        required: ["id"],
        properties: {
          id: { type: "string", description: "验证卡 ID" },
          name: { type: "string", description: "新的验证名称（可选）" },
          taskIds: { type: "array", items: { type: "string" }, description: "关联任务 ID 数组（可选，全量替换）" },
          note: { type: "string", description: "备注（可选，传空串清除）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多编辑 50 张验证卡");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.id) throw new Error("缺少验证卡 ID");
      const { id, ...patch } = it;
      const v = data.updateVerification(input.projectId, id, patch);
      ok.push(v);
    } catch (e) {
      fail.push({ index: i + 1, id: it?.id || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) lines.push(`已更新：${ok.map((v) => v.id).join("、")}`);
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
