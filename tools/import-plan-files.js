import { createDataAccess } from "../lib/data.js";
import { parsePlanFile } from "../lib/plan-import.js";
import { createHostFs } from "../lib/host-fs.js";

export const name = "import_plan_files";
export const description = "从本地文件批量导入方案（txt / md / docx）。逐条独立：每项 filePath + 可选 autoCreate（不传则用顶层 autoCreate，默认 false 仅返回解析结果）。非支持类型 / 超 5MB 拒绝该条，不影响其余条。";
export const parameters = {
  type: "object",
  required: ["projectId", "items"],
  properties: {
    projectId: { type: "string", description: "项目 ID" },
    autoCreate: { type: "boolean", description: "是否直接创建方案（顶层默认，items 内的 autoCreate 可覆盖；默认 false 仅解析预览）" },
    items: {
      type: "array",
      description: "文件列表（最多 50 个），每项含 filePath + 可选 autoCreate",
      items: {
        type: "object",
        required: ["filePath"],
        properties: {
          filePath: { type: "string", description: "本地文件绝对路径（.txt / .md / .markdown / .docx）" },
          autoCreate: { type: "boolean", description: "是否直接创建方案（可选，覆盖顶层 autoCreate）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const items = input.items;
  if (!Array.isArray(items) || items.length === 0) throw new Error("items 不能为空");
  if (items.length > 50) throw new Error("单次最多导入 50 个文件");

  const data = createDataAccess(toolCtx.dataDir);
  // v2 子进程读不到工作区路径，走宿主资源通道（app/resources.read）
  const hostFs = toolCtx.hostFs || createHostFs(toolCtx.resources);
  const ok = [];
  const fail = [];

  for (let i = 0; i < items.length; i++) {
    const it = items[i] || {};
    try {
      const filePath = String(it.filePath || "").trim();
      if (!filePath) throw new Error("缺少文件路径");
      const read = await hostFs.readBuffer(filePath);
      if (!read.ok) throw new Error(`文件读取失败：${read.error}（${filePath}）`);
      const parsed = parsePlanFile(filePath, read.bytes);
      const autoCreate = it.autoCreate === undefined ? !!input.autoCreate : !!it.autoCreate;
      if (autoCreate) {
        const plan = data.createPlan(input.projectId, parsed.title, parsed.content);
        ok.push({ filePath, title: parsed.title, created: true, planId: plan.id, len: parsed.content.length });
      } else {
        ok.push({ filePath, title: parsed.title, created: false, len: parsed.content.length });
      }
    } catch (e) {
      fail.push({ index: i + 1, path: it.filePath || "", error: e.message });
    }
  }

  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) {
    lines.push("成功：");
    for (const o of ok) {
      lines.push(o.created
        ? `  - 已从文件创建方案「${o.title}」[ID: ${o.planId}]（${o.len} 字符）`
        : `  - ${o.filePath} → 标题「${o.title}」（${o.len} 字符，未创建）`);
    }
  }
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 ${f.path}：${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
