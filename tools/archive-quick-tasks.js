import { createDataAccess } from "../lib/data.js";

export const name = "archive_quick_tasks";
export const description = "批量归档临时任务：传 ids 批量归档、传 all=true 归档全部已完成/已转化，传 id 单条归档（三选一）";
export const parameters = {
  type: "object",
  properties: {
    id: { type: "string", description: "单条归档：临时任务 ID（与 ids/all 三选一）" },
    ids: { type: "array", items: { type: "string" }, description: "批量归档：临时任务 ID 列表" },
    all: { type: "boolean", description: "归档全部已完成/已转化任务（true）" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (input.id) {
    const task = data.archiveQuickTask(input.id);
    return { content: [{ type: "text", text: `已归档 [ID: ${task.id}] ${task.content}` }] };
  }
  const result = data.archiveQuickTasks({ ids: input.ids, all: input.all });
  return { content: [{ type: "text", text: `已归档 ${result.archived} 条临时任务` }] };
}
