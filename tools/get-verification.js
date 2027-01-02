import { createDataAccess } from "../lib/data.js";

export const name = "get_verification";
export const description = "按 ID 查询单张验证卡详情（无需 projectId，支持完整 ID 或唯一短前缀全局解析）：基本信息 + 关联任务/方案 + 进度 + 卡内全部验证项清单（分类/内容/勾选状态/备注/评论/执行方式）。已合并原 list_verification_items";
export const parameters = {
  type: "object",
  required: ["id"],
  properties: {
    id: { type: "string", description: "验证卡 ID（完整 ID 或唯一短前缀）" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const v = data.getVerificationGlobal(input.id);
  if (!v) return { content: [{ type: "text", text: `验证卡 ${input.id} 不存在` }] };
  const tasks = v.taskNames.map((t) => `${t.name}${t.done ? "（已完成）" : ""}`).join("、") || "无关联任务";
  const plans = v.planNames.map((p) => p.name).join("、") || "无关联方案";
  const lines = [
    `验证卡 [ID: ${v.id}]（所属项目：${v.projectName} [${v.projectId}]）`,
    `名称：${v.name}`,
    `备注：${v.note || "无"}`,
    `关联任务：${tasks}`,
    `关联方案：${plans}`,
    `进度：${v.progress.done}/${v.progress.total}`,
  ];

  // 卡内验证项清单（原 list_verification_items 的能力）
  const r = data.listVerificationItems(v.projectId, v.id);
  lines.push("");
  lines.push(`【验证项 (${r.total})】`);
  if (!r.total) lines.push("  （空）");
  else {
    for (const it of r.items) {
      const kindText = it.kind && it.kind !== "human" ? ` [${it.kind}]` : "";
      lines.push(`- [${it.id}] ${it.status ? "✓已通过" : "未验证"} [${it.category || "通用"}]${kindText} ${it.content}${it.note ? `（备注: ${it.note}）` : ""}${it.comment ? `（评论: ${it.comment}）` : ""}`);
    }
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
