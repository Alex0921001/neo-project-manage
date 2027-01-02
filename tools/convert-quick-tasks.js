import { createDataAccess } from "../lib/data.js";

export const name = "convert_quick_tasks";
export const description = "批量将临时任务转为项目下的正式任务（每项含 id + projectId，可选 name / priority；事务内完成：建任务 + 标记已转化）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["items"],
  properties: {
    items: {
      type: "array",
      description: "转化列表（最多 50 条），每项含 id + projectId",
      items: {
        type: "object",
        required: ["id", "projectId"],
        properties: {
          id: { type: "string", description: "临时任务 ID" },
          projectId: { type: "string", description: "目标项目 ID" },
          name: { type: "string", description: "正式任务名称（可选，默认沿用临时任务内容）" },
          priority: { type: "string", enum: ["P0", "P1", "P2", "P3", "P4", "P5"], description: "优先级（可选，默认 P3）" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多转化 50 条临时任务");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.id) throw new Error("缺少临时任务 ID");
      const { quickTask, taskId } = data.convertQuickTask(it.id, {
        projectId: it.projectId,
        name: it.name,
        priority: it.priority,
      });
      ok.push({ taskId, quickTask });
    } catch (e) {
      fail.push({ index: i + 1, id: it?.id || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条`];
  if (ok.length) {
    lines.push("成功：");
    for (const o of ok) lines.push(`  - 临时任务 ${o.quickTask.id} → 任务 [ID: ${o.taskId}]（项目 ${o.quickTask.convertedProject}）`);
  }
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
