import { createDataAccess } from "../lib/data.js";

export const name = "get_customer";
export const description = "获取单个客户详情：基本信息 + 文件清单 + 备注 + 关联项目（已合并原 list_customer_files / list_customer_notes / list_customer_projects；文件可按 ext / name 过滤）";
export const parameters = {
  type: "object",
  required: ["customerId"],
  properties: {
    customerId: { type: "string", description: "客户 ID" },
    ext: { type: "string", description: "文件类型/扩展名（可选，如 pdf、docx；只看文件清单时生效）" },
    name: { type: "string", description: "文件名关键词（可选，模糊匹配；只看文件清单时生效）" },
  },
};

export async function execute(input, toolCtx) {
  const data = createDataAccess(toolCtx.dataDir);
  const c = data.getCustomer(input.customerId);
  if (!c) throw new Error(`客户 ${input.customerId} 不存在`);

  const files = data.listCustomerFiles(input.customerId, { ext: input.ext || "", name: input.name || "" });
  const notes = data.listCustomerNotes(input.customerId);
  const projects = data.listCustomerProjects(input.customerId);

  const lines = [
    `客户：${c.name}`,
    c.enName ? `英文名称：${c.enName}` : null,
    c.industry ? `客户行业：${c.industry}` : null,
    `统计：文件 ${c.fileCount} / 备注 ${c.noteCount} / 项目 ${c.projectCount}`,
    `创建时间：${c.createdAt}`,
    `ID：${c.id}`,
    "",
  ].filter((x) => x !== null);

  // 文件（支持 ext / name 过滤，等同原 list_customer_files 的能力）
  lines.push(`【文件 (${files.length})】`);
  if (!files.length) lines.push("  （无）");
  else {
    for (const f of files) {
      const size = f.size === null ? "未知" : `${(f.size / 1024).toFixed(1)} KB`;
      lines.push(`📄 ${f.name} [类型: ${f.ext || "无扩展名"}] [大小: ${size}] [路径: ${f.path}] [登记: ${f.createdAt.slice(0, 10)}] [ID: ${f.id}]`);
    }
  }

  // 备注（原文返回，保留换行与空格）
  lines.push("");
  lines.push(`【备注 (${notes.length})】`);
  if (!notes.length) lines.push("  （无）");
  else notes.forEach((n, i) => lines.push(`--- 备注 ${i + 1} [ID: ${n.id}] [${n.createdAt.slice(0, 10)}] ---\n${n.content}`));

  // 关联项目（按开始时间倒序）
  lines.push("");
  lines.push(`【关联项目 (${projects.length})】`);
  if (!projects.length) lines.push("  （无）");
  else {
    for (const p of projects) {
      const range = p.planStart || p.planEnd ? `[计划: ${p.planStart || "-"} ~ ${p.planEnd || "-"}]` : "[计划: 未设置]";
      const arch = p.archived ? " [已归档]" : "";
      const set = p.projectSetName ? ` [项目集: ${p.projectSetName}]` : "";
      lines.push(`📁 ${p.name}${arch} [状态: ${p.status}]${set} ${range} [ID: ${p.id}]`);
    }
  }

  return { content: [{ type: "text", text: lines.join("\n") }] };
}
