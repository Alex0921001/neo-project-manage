import { createDataAccess } from "../lib/data.js";

export const name = "move_project_files";
export const description = "批量移动文件登记到文件夹（每项含 fileId + folderId：不传 folderId=不动；root/空串=移回根目录）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["projectId", "items"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
    items: {
      type: "array",
      description: "待移动文件列表（最多 50 个）",
      items: {
        type: "object",
        required: ["fileId"],
        properties: {
          fileId: { type: "string", description: "文件 ID" },
          folderId: { type: "string", description: "目标文件夹 ID（不传=不动；root/空串=根目录）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多移动 50 个文件");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.fileId) throw new Error("缺少文件 ID");
      const folderId = it.folderId === undefined ? undefined : (it.folderId === "" || it.folderId === "root" ? null : it.folderId);
      const f = data.moveFile(input.projectId, it.fileId, folderId);
      ok.push(f);
    } catch (e) {
      fail.push({ index: i + 1, id: it?.fileId || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) {
    lines.push("成功：");
    for (const f of ok) lines.push(`  - 「${f.name}」→ ${f.folderId ? `文件夹 ${f.folderId}` : "根目录"}`);
  }
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
