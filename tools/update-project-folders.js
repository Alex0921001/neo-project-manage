import { createDataAccess } from "../lib/data.js";

export const name = "update_project_folders";
export const description = "批量更新文件夹：改名 + 换父级（可只传其一）。换父级防环（不能把自己/子孙设为父级），同级重名拒绝。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["projectId", "items"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
    items: {
      type: "array",
      description: "文件夹列表（最多 50 个），每项含 folderId（必填）+ name / parentId",
      items: {
        type: "object",
        required: ["folderId"],
        properties: {
          folderId: { type: "string", description: "文件夹 ID" },
          name: { type: "string", description: "新名称（可选，≤50 字符）" },
          parentId: { type: "string", description: "新父文件夹 ID（可选；传空字符串=移到根目录）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多更新 50 个文件夹");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.folderId) throw new Error("缺少文件夹 ID");
      const folder = data.updateFolder(input.projectId, it.folderId, {
        name: it.name,
        parentId: it.parentId === undefined ? undefined : it.parentId || null,
      });
      ok.push(folder);
    } catch (e) {
      fail.push({ index: i + 1, id: it?.folderId || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) {
    lines.push("成功：");
    for (const f of ok) lines.push(`  - 「${f.name}」[ID: ${f.id}] 父级: ${f.parentId ? `文件夹 ${f.parentId}` : "根目录"}`);
  }
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
