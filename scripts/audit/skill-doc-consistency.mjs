/**
 * SKILL.md ↔ tools/*.js 参数一致性审计（可重复执行）
 *
 * 背景：skills/neo-project-manage-tools/SKILL.md 是给 Agent 的工具速查表，
 * 表里写错的参数名 / 漏写的必填项会直接让调用方传错字段、多绕几轮。
 * 本脚本把「文档声称的必填参数」与「工具 schema」对账，覆盖三层：
 *   1. 顶层 required 字段
 *   2. 数组参数的嵌套必填（items[].content、tasks[].name 这类）
 *   3. required 字段的枚举值域（targetType、status、scope 这类）
 *
 * 用法：node scripts/audit/skill-doc-consistency.mjs
 * 退出码：0 = 无不一致；1 = 存在 ERROR（WARN 不影响退出码）
 *
 * 文档写法约定（参数列）：
 *   顶层必填        `projectId`+`name`
 *   数组嵌套必填    `projectId`+`tasks`（`tasks[].name`）
 *   枚举值域        在参数列内写出至少一个合法值，如（status: 待处理/已完成/已取消）
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SKILL_PATH = path.join(ROOT, "skills", "neo-project-manage-tools", "SKILL.md");

// tools-hidden.json 里的工具不注册（源码保留），不要求文档覆盖
const hiddenTools = new Set();
try {
  const hiddenJson = JSON.parse(readFileSync(path.join(ROOT, "tools-hidden.json"), "utf-8"));
  if (Array.isArray(hiddenJson.hidden)) for (const n of hiddenJson.hidden) hiddenTools.add(String(n));
} catch { /* 无清单忽略 */ }

/** name -> { required, props, nested: [{prop, fields}], enums: [{prop, field|null, values}] } */
const tools = new Map();
for (const f of readdirSync(path.join(ROOT, "tools")).filter((x) => x.endsWith(".js"))) {
  const mod = await import(pathToFileURL(path.join(ROOT, "tools", f)).href);
  if (hiddenTools.has(mod.name)) continue;
  const params = mod.parameters ?? {};
  const props = params.properties ?? {};
  const required = params.required ?? [];
  const nested = [];
  const enums = [];
  for (const [prop, schema] of Object.entries(props)) {
    if (schema?.type === "array" && schema.items?.required?.length) {
      nested.push({ prop, fields: schema.items.required });
    }
    if (schema?.enum) enums.push({ prop, field: null, values: schema.enum });
    if (schema?.type === "array" && schema.items?.properties) {
      for (const [field, fSchema] of Object.entries(schema.items.properties)) {
        if (fSchema?.enum) enums.push({ prop, field, values: fSchema.enum });
      }
    }
  }
  tools.set(mod.name, { required, props: Object.keys(props), nested, enums });
}

const allProps = new Set([...tools.values()].flatMap((t) => t.props));
const backticks = (s) => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
const expand = (t) => {
  if (/\(s\)$/.test(t)) return [t.slice(0, -3), t.slice(0, -3) + "s"];
  return [t];
};
const segSplit = (s) => s.split(/\s*(?:\/|、|→)\s*/).map((x) => x.trim()).filter(Boolean);
const looksLikeTool = (t) => /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/.test(t);

/** 参数列里的 backtick 片段 → { thin: Set(顶层名), nested: Set('prop[].field') } */
function parseParamCell(cell) {
  const thin = new Set();
  const nested = new Set();
  for (const raw of backticks(cell)) {
    const m = raw.match(/^([a-zA-Z0-9_]+)\[\]\.([a-zA-Z0-9_]+)$/);
    if (m) {
      thin.add(m[1]); // `items[].content` 同时证明顶层 items 存在
      nested.add(`${m[1]}[].${m[2]}`);
      continue;
    }
    const bare = raw.replace(/\[\].*$/, "");
    if (allProps.has(bare)) thin.add(bare);
  }
  return { thin, nested };
}

const NON_TOOL = new Set(["crea", "upda", "dele", "list", "quic", "togg", "link", "unli", "repo", "veri", "add_", "get_"]);

const errors = [];
const warns = [];
const seen = new Set();
const rowsWithParams = new Set();

const lines = readFileSync(SKILL_PATH, "utf8").split(/\r?\n/);
for (let i = 0; i < lines.length; i++) {
  const line = lines[i].trim();
  if (!line.startsWith("|") || /^\|[\s:|-]+\|$/.test(line)) continue;
  const cells = line.split("|").slice(1, -1).map((c) => c.trim());
  if (cells.length < 2) continue;

  let toolIdx = -1;
  for (let c = 0; c < cells.length; c++) {
    if (backticks(cells[c]).flatMap(expand).some((t) => tools.has(t))) {
      toolIdx = c;
      break;
    }
  }
  if (toolIdx < 0) continue;

  const names = backticks(cells[toolIdx]).flatMap(expand).filter((t) => tools.has(t));
  const paramCell = cells[toolIdx + 1] ?? "";
  const { thin, nested } = parseParamCell(paramCell);
  const hasParams = thin.size > 0 || nested.size > 0;

  if (names.length > 1) {
    // 多个工具挤一格时参数无法逐一如归属，只允许「无」或省略
    if (hasParams) warns.push(`L${i + 1} [${names.join(", ")}] 多工具同行且写了参数，无法归属到具体工具`);
    for (const n of names) seen.add(n);
    continue;
  }

  const name = names[0];
  seen.add(name);
  const info = tools.get(name);
  const at = `L${i + 1} ${name}`;

  if (!hasParams) {
    // 正文/约束表里提到工具但没有参数列，不算错；真正的缺口由文末 noParam 汇总
    continue;
  }
  rowsWithParams.add(name);

  const wrong = [...thin].filter((c) => !info.props.includes(c));
  if (wrong.length) {
    errors.push(`${at} 字段名错 [${wrong.join(", ")}]：该工具只支持 [${info.props.join(", ")}]`);
  }

  // 1) 顶层必填
  const missingTop = info.required.filter((r) => !thin.has(r));
  if (missingTop.length) {
    errors.push(`${at} 必填漏写 [${missingTop.join(", ")}]；文档只写了 [${[...thin].join(", ") || "无"}]`);
  }

  // 2) 嵌套必填
  for (const { prop, fields } of info.nested) {
    const declared = [...nested].filter((x) => x.startsWith(`${prop}[].`)).map((x) => x.slice(prop.length + 3));
    const missingFields = fields.filter((f) => !declared.includes(f));
    if (missingFields.length) {
      errors.push(`${at} 嵌套必填漏写 ${prop}[].{${missingFields.join(", ")}}；文档写了 ${prop}[].{${declared.join(", ") || "无"}}`);
    }
  }

  // 3) required 字段的枚举值域
  const requiredSet = new Set(info.required);
  for (const { prop, field, values } of info.enums) {
    const isRequired = field ? info.nested.some((n) => n.prop === prop && n.fields.includes(field)) : requiredSet.has(prop);
    if (!isRequired) continue;
    const shown = values.some((v) => paramCell.includes(String(v)));
    if (!shown) {
      warns.push(`${at} 枚举值域未标：${field ? `${prop}[].${field}` : prop} 取 ${values.join(" / ")}`);
    }
  }
}

for (const raw of backticks(lines.join("\n"))) {
  for (const t of expand(raw)) {
    if (tools.has(t) || allProps.has(t) || NON_TOOL.has(t)) continue;
    if (!looksLikeTool(t) || t.includes(".") || t.includes("/")) continue;
  }
}

const noParam = [...tools.keys()].filter(
  (t) => seen.has(t) && !rowsWithParams.has(t) && tools.get(t).required.length > 0,
);
if (noParam.length) {
  warns.push(`未标必填参数的工具：${noParam.map((t) => `${t}[${tools.get(t).required.join(",")}]`).join("  ")}`);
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
