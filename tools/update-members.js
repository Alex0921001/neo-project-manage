import { createDataAccess } from "../lib/data.js";

export const name = "update_members";
export const description = "批量编辑成员名称（重名会报错）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["items"],
  properties: {
    items: {
      type: "array",
      description: "成员列表（最多 50 个），每项含 id + name",
      items: {
        type: "object",
        required: ["id", "name"],
        properties: {
          id: { type: "string", description: "成员 ID" },
          name: { type: "string", description: "新的成员名称" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多更新 50 个成员");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.id) throw new Error("缺少成员 ID");
      const m = data.renameMember(it.id, it.name);
      ok.push(m);
    } catch (e) {
      fail.push({ index: i + 1, id: it?.id || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) {
    lines.push("成功：");
    for (const m of ok) lines.push(`  - 「${m.name}」[ID: ${m.id}]`);
  }
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
