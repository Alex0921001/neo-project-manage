import { createDataAccess } from "../lib/data.js";

export const name = "delete_verification_items";
export const description = "批量删除验证项（删除留内容快照审计）。两种用法：① 传 ids 按 ID 删（逐条独立，单条失败不影响其他条）；② 传 verificationId + category（可选）按分组清空该验证卡内该分组的全部验证项（category 空串/不传 = 「通用」组，等同原 clear_verification_group）。";
export const parameters = {
  type: "object",
  required: ["projectId"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
    ids: {
      type: "array",
      description: "要删除的验证项 ID 列表（最多 50 个）；传了 ids 就按 ID 删",
      items: { type: "string", description: "验证项 ID" },
    },
    verificationId: { type: "string", description: "按分组清空时必填：验证卡 ID" },
    category: { type: "string", description: "按分组清空时的分组名称（空串或不传 = 「通用」组）" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);

  // 用法 ①：按 ids 删除（原有能力）
  if (Array.isArray(input.ids) && input.ids.length > 0) {
    if (input.ids.length > 50) throw new Error("单次最多删除 50 个验证项");
    const res = data.deleteVerificationItems(input.projectId, input.ids);
    const lines = [`✅ 成功 ${res.success.length} 条，失败 ${res.failed.length} 条`];
    if (res.success.length) {
      lines.push(`已删除：${res.success.map((s) => s.id).join("、")}`);
    }
    if (res.failed.length) {
      lines.push("失败：");
      for (const f of res.failed) lines.push(`  - [ID: ${f.id || "-"}] ${f.error}`);
    }
    return { content: [{ type: "text", text: lines.join("\n") }] };
  }

  // 用法 ②：按验证卡 + 分组清空（原 clear_verification_group）
  if (input.verificationId) {
    const category = String(input.category || "").trim();
    const result = data.clearVerificationItems(input.projectId, input.verificationId, category);
    return {
      content: [{ type: "text", text: `已清空分组「${category || "通用"}」的 ${result.deleted} 条验证项` }],
    };
  }

  throw new Error("请提供 ids，或传 verificationId（+ 可选 category）按分组清空");
}
