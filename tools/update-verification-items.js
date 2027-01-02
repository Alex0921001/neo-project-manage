import { createDataAccess } from "../lib/data.js";

export const name = "update_verification_items";
export const description = "批量编辑验证项：每项含 id + 可改字段 content/category/note/comment/kind/instruction，还可传 done（true=勾选通过，false=退回，走勾选逻辑：写勾选时间/操作人 + 审计「验证通过/验证退回」）。已合并原 toggle_verification_items。逐条独立：单条失败不影响其他条，返回成功/失败清单及原因。";
export const parameters = {
  type: "object",
  required: ["projectId", "items"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
    items: {
      type: "array",
      description: "验证项列表（最多 50 个）",
      items: {
        type: "object",
        required: ["id"],
        properties: {
          id: { type: "string", description: "验证项 ID" },
          content: { type: "string", description: "新的验证内容" },
          category: { type: "string", description: "分类（可选）" },
          note: { type: "string", description: "备注（可选，传空串清除）" },
          comment: { type: "string", description: "验证项评论/不通过理由（可选，传空串清除）" },
          kind: { type: "string", enum: ["human", "agent", "assertion"], description: "执行方式（可选）：agent 由 Agent 执行；assertion 为数据断言（verify_assertion_items 执行）" },
          instruction: { type: "string", description: "Agent 验证指令或断言四元组 JSON（可选）：kind=agent 时为指令；kind=assertion 时为 {target,field,op,value} JSON" },
          done: { type: "boolean", description: "勾选/退回目标状态：true=勾选通过，false=退回（可选）" },
        },
      },
    },
  },
};

const EDIT_KEYS = ["content", "category", "note", "comment", "kind", "instruction"];

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多编辑 50 个验证项");

  const editItems = [];
  const toggleItems = [];
  const failed = [];
  input.items.forEach((it, i) => {
    if (!it || !it.id) {
      failed.push({ id: it?.id || null, index: i + 1, error: "缺少验证项 ID" });
      return;
    }
    const patch = { id: it.id };
    let hasEdit = false;
    for (const k of EDIT_KEYS) {
      if (it[k] !== undefined) { patch[k] = it[k]; hasEdit = true; }
    }
    if (hasEdit) editItems.push(patch);
    if (it.done !== undefined) toggleItems.push({ id: it.id, done: it.done });
    if (!hasEdit && it.done === undefined) {
      failed.push({ id: it.id, index: i + 1, error: "未提供可改字段（content/category/note/comment/kind/instruction/done）" });
    }
  });

  const okMap = new Map();
  if (editItems.length) {
    const res = data.updateVerificationItems(input.projectId, editItems);
    for (const s of res.success) okMap.set(s.id, "已编辑");
    for (const f of res.failed) failed.push(f);
  }
  if (toggleItems.length) {
    const res = data.toggleVerificationItems(input.projectId, toggleItems);
    for (const s of res.success) okMap.set(s.id, s.status ? "勾选通过" : "退回");
    for (const f of res.failed) if (!okMap.has(f.id)) failed.push(f);
  }

  const lines = [`✅ 成功 ${okMap.size} 条，失败 ${failed.length} 条`];
  if (okMap.size) {
    lines.push("成功：");
    for (const [id, label] of okMap) lines.push(`  - ${id} ${label}`);
  }
  if (failed.length) {
    lines.push("失败：");
    for (const f of failed) lines.push(`  - 第 ${f.index || "-"} 条 [ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
