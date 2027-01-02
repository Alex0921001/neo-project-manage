import { createDataAccess } from "../lib/data.js";

export const name = "restore_versions";
export const description = "批量还原需求/方案到指定历史版本（旧内容作为新版本存入，版本链不断，可随时再还原）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["projectId", "items"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
    items: {
      type: "array",
      description: "还原项列表（最多 50 个），每项含 targetType + targetId + versionId",
      items: {
        type: "object",
        required: ["targetType", "targetId", "versionId"],
        properties: {
          targetType: { type: "string", enum: ["plan", "requirement"], description: "对象类型" },
          targetId: { type: "string", description: "对象 ID（支持短前缀）" },
          versionId: { type: "string", description: "版本 ID（list_versions 返回）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多还原 50 个版本");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.targetId || !it.versionId) throw new Error("缺少 targetId 或 versionId");
      data.restoreVersion(input.projectId, it.targetType, it.targetId, it.versionId);
      ok.push(it);
    } catch (e) {
      fail.push({ index: i + 1, id: it?.versionId || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条（还原内容已作为新版本保存）`];
  if (ok.length) {
    lines.push("已还原：");
    for (const o of ok) lines.push(`  - ${o.targetType} ${o.targetId} ← 版本 ${o.versionId}`);
  }
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [版本ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
