import { createDataAccess } from "../lib/data.js";

export const name = "register_project_files";
export const description = "批量按本地文件路径登记文件资产到项目（每项含 filePath + digest 可选；读取 size/ext 元信息，路径失效仍登记）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["projectId", "items"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
    items: {
      type: "array",
      description: "文件列表（最多 50 个）",
      items: {
        type: "object",
        required: ["filePath"],
        properties: {
          filePath: { type: "string", description: "文件绝对路径" },
          digest: { type: "string", description: "正文摘要（可选，限 500 字）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多登记 50 个文件");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !String(it.filePath || "").trim()) throw new Error("缺少文件路径");
      const f = data.addFile(input.projectId, it.filePath, it.digest);
      ok.push(f);
    } catch (e) {
      fail.push({ index: i + 1, path: it?.filePath || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) {
    lines.push("成功：");
    for (const f of ok) lines.push(`  - 「${f.name}」[ID: ${f.id}] 大小: ${f.size ?? "未知"} 类型: ${f.ext ?? "未知"}`);
  }
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 ${f.path}：${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
