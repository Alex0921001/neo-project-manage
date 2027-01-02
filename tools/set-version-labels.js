import { createDataAccess } from "../lib/data.js";

export const name = "set_version_labels";
export const description = "批量给版本快照补备注（「标记重要」，最长 60 字；传空清除）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["projectId", "items"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
    items: {
      type: "array",
      description: "版本列表（最多 50 个），每项含 versionId + label",
      items: {
        type: "object",
        required: ["versionId"],
        properties: {
          versionId: { type: "string", description: "版本 ID（list_versions 返回）" },
          label: { type: "string", description: "备注文本（可选，传空清除）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多设置 50 个版本备注");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.versionId) throw new Error("缺少版本 ID");
      data.setVersionLabel(input.projectId, it.versionId, it.label ?? null);
      ok.push(it.versionId);
    } catch (e) {
      fail.push({ index: i + 1, id: it?.versionId || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) lines.push(`已更新：${ok.join("、")}`);
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [版本ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
