import { createDataAccess } from "../lib/data.js";

export const name = "delete_customer_files";
export const description = "批量删除客户的文件登记（只删登记记录，不动磁盘上的文件）。逐条独立：单条失败不影响其他条。";
export const parameters = {
  type: "object",
  required: ["items"],
  properties: {
    items: {
      type: "array",
      description: "待删文件登记列表（最多 50 个），每项含 customerId + fileId",
      items: {
        type: "object",
        required: ["customerId", "fileId"],
        properties: {
          customerId: { type: "string", description: "客户 ID" },
          fileId: { type: "string", description: "文件登记 ID" },
        },
      },
    },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("items 不能为空");
  if (input.items.length > 50) throw new Error("单次最多删除 50 个客户文件登记");
  const ok = [];
  const fail = [];
  input.items.forEach((it, i) => {
    try {
      if (!it || !it.customerId || !it.fileId) throw new Error("缺少客户 ID 或文件 ID");
      data.deleteCustomerFile(it.customerId, it.fileId);
      ok.push(it.fileId);
    } catch (e) {
      fail.push({ index: i + 1, id: it?.fileId || "", error: e.message });
    }
  });
  const lines = [`✅ 成功 ${ok.length} 条，失败 ${fail.length} 条（磁盘文件不受影响）`];
  if (ok.length) lines.push(`已删除：${ok.join("、")}`);
  if (fail.length) {
    lines.push("失败：");
    for (const f of fail) lines.push(`  - 第 ${f.index} 条 [文件ID: ${f.id || "-"}] ${f.error}`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
