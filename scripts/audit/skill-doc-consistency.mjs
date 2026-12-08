/**
 * SKILL.md ↔ tools/*.js 参数一致性审计（可重复执行）
 *
 * 背景：skills/neo-project-manage/SKILL.md 是给 Agent 的工具速查表，
 * 表里写错的参数名 / 漏写的必填项会直接让调用方传错字段、多绕几轮。
 * 本脚本把「文档声称的必填参数」与「工具 schema 的 parameters.required」对账。
 *
 * 用法：node scripts/audit/skill-doc-consistency.mjs
 * 退出码：0 = 无不一致；1 = 存在 ERROR（WARN 不影响退出码）
 *
 * 判定等级：
 *  ERROR 必填漏写   —— 该行有"必填参数"列，但工具 required 里的字段没出现
 *  ERROR 字段名错   —— 单工具单元格里声称了该工具 schema 完全没有的参数（归属明确）
 *  WARN  字段名待确认 —— 多工具挤在同一格、参数又只写了一套时，无法逐个归属，只提示人工复核
 *  WARN  未标参数   —— 文档提到该工具，但全文没给它任何必填参数信息
 *  WARN  未覆盖     —— 工具从未在文档出现
 *  WARN  疑似工具名不存在
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SKILL_PATH = path.join(ROOT, "skills", "neo-project-manage-tools", "SKILL.md");

const tools = new Map();
for (const f of readdirSync(path.join(ROOT, "tools")).filter((x) => x.endsWith(".js"))) {
  const mod = await import(pathToFileURL(path.join(ROOT, "tools", f)).href);
  tools.set(mod.name, {
    required: mod.parameters?.required ?? [],
    props: Object.keys(mod.parameters?.properties ?? {}),
  });
}
const allProps = new Set([...tools.values()].flatMap((t) => t.props));

const backticks = (s) => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
const expand = (t) => (/\(s\)$/.test(t) ? [t.slice(0, -3), t.slice(0, -3) + "s"] : [t]);
const normParam = (t) => t.replace(/\[\].*$/, ""); // items[].done → items
const segSplit = (s) => s.split(/\s*(?:\/|、|→)\s*/).map((x) => x.trim()).filter(Boolean);
const looksLikeTool = (t) => /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/.test(t);

const NON_TOOL = new Set([
  "crea", "upda", "dele", "list", "quic", "togg", "link", "unli", "repo", "veri",
  "add_", "get_", "dele_", "upda_", "crea_", "tool_help", "annotation", "view", "summary",
  "evidence",
]);

const errors = [];
const warns = [];
const seen = new Set();
const claimsByTool = new Map(); // tool -> Set(param)，跨行合并
const rowsWithParams = new Set(); // 有真实参数列的行的工具

const lines = readFileSync(SKILL_PATH, "utf8").split(/\r?\n/);
for (let i = 0; i < lines.length; i++) {
  const line = lines[i].trim();
  if (!line.startsWith("|") || /^\|[\s:|-]+\|$/.test(line)) continue;
  const cells = line.split("|").slice(1, -1).map((c) => c.trim());
  if (cells.length < 2) continue;

  let toolIdx = -1;
  for (let c = 0; c < cells.length; c++) {
    if (backticks(cells[c]).flatMap(expand).some((t) => tools.has(t))) { toolIdx = c; break; }
  }
  if (toolIdx < 0) continue;

  const toolSegs = segSplit(cells[toolIdx]);
  const paramCell = cells[toolIdx + 1] ?? "";
  const paramsOf = (s) => backticks(s).map(normParam).filter((t) => allProps.has(t));
  const paramCellIsReal = paramsOf(paramCell).length > 0;
  const paramSegs = segSplit(paramCell);
  const aligned = paramCellIsReal && paramSegs.length === toolSegs.length && toolSegs.length > 1;

  for (let s = 0; s < toolSegs.length; s++) {
    const seg = toolSegs[s];
    const names = backticks(seg).flatMap(expand).filter((t) => tools.has(t));
    const inline = paramsOf(seg);
    const fromCell = aligned
      ? paramsOf(paramSegs[s])
      : paramCellIsReal
        ? paramSegs.flatMap(paramsOf)
        : [];
    const claimed = new Set([...inline, ...fromCell]);
    const unionMode = paramCellIsReal && !aligned && toolSegs.length > 1;

    for (const name of names) {
      const at = `L${i + 1} ${name}`;
      seen.add(name);
      if (!claimsByTool.has(name)) claimsByTool.set(name, new Set());
      for (const p of claimed) claimsByTool.get(name).add(p);
      if (paramCellIsReal) rowsWithParams.add(name);

      const info = tools.get(name);
      if (paramCellIsReal) {
        const missing = info.required.filter((r) => !claimed.has(r));
        if (missing.length) {
          errors.push(`${at} 必填漏写 [${missing.join(", ")}]；文档只写了 [${[...claimed].join(", ") || "无"}]`);
        }
        const wrong = [...claimed].filter((c) => !info.props.includes(c));
        if (wrong.length) {
          if (unionMode) {
            warns.push(`${at} 字段名待确认 [${wrong.join(", ")}]：多工具同行、参数只写了一套，无法归属（实际支持 [${info.props.join(", ")}]）`);
          } else {
            errors.push(`${at} 字段名错 [${wrong.join(", ")}]：该工具只支持 [${info.props.join(", ")}]`);
          }
        }
      }
    }
  }

  for (const raw of backticks(line)) {
    for (const t of expand(raw)) {
      if (tools.has(t) || allProps.has(t) || NON_TOOL.has(t)) continue;
      if (!looksLikeTool(t) || t.includes(".") || t.includes("/")) continue;
      warns.push(`L${i + 1} 疑似工具名不存在: ${t}`);
    }
  }
}

// 全文都没给过必填信息的工具
const noParam = [...tools.keys()].filter(
  (t) => seen.has(t) && !rowsWithParams.has(t) && tools.get(t).required.length > 0,
);
if (noParam.length) {
  warns.push(`未标必填参数的工具（全文无参数列）：${noParam.map((t) => `${t}[${tools.get(t).required.join(",")}]`).join("  ")}`);
}
const uncovered = [...tools.keys()].filter((t) => !seen.has(t));
if (uncovered.length) {
  warns.push(`未覆盖的工具：${uncovered.map((t) => `${t}[${tools.get(t).required.join(",")}]`).join("  ")}`);
}

const out = [];
out.push(`工具总数: ${tools.size}　文档提及: ${seen.size}`);
out.push(`\nERROR (${errors.length})`);
for (const e of errors) out.push("  ✗ " + e);
out.push(`\nWARN (${warns.length})`);
for (const w of warns) out.push("  · " + w);
console.log(out.join("\n"));
process.exit(errors.length ? 1 : 0);
