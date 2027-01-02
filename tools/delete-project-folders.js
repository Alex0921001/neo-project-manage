import { createDataAccess } from "../lib/data.js";

export const name = "delete_project_folders";
export const description = "批量删除文件夹（真删除语义）：递归删除每个文件夹及其所有子孙文件夹，并级联删除这些文件夹内的文件登记（磁盘文件不受影响），不可恢复。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["projectId", "items"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
    items: {
      type: "array",
      description: "待删文件夹列表（最多 50 个），每项含 folderId",
      items: {
        type: "object",
        required: ["folderId"],
        properties: {
          folderId: { type: "string", description: "文件夹 ID" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多删除 50 个文件夹");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.folderId) throw new Error("缺少文件夹 ID");
      const r = data.deleteFolder(input.projectId, it.folderId);
      const extra = [];
      if (r?.deletedFolders > 1) extra.push(`含 ${r.deletedFolders - 1} 个子文件夹`);
      if (r?.deletedFiles) extra.push(`级联删除 ${r.deletedFiles} 个文件登记`);
      ok.push({ id: it.folderId, extra: extra.join("，") });
    } catch (e) {
      fail.push({ index: i + 1, id: it?.folderId || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条（磁盘文件不受影响）`];
  if (ok.length) {
    lines.push("成功：");
    for (const o of ok) lines.push(`  - ${o.id}${o.extra ? `（${o.extra}）` : ""}`);
  }
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
