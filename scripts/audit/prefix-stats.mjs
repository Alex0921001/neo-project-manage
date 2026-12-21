// 统计工具名前 4 字符前缀分布，用于刷新 SKILL.md 的前缀表
import { readdirSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";

const dir = path.resolve("tools");
const hidden = new Set();
try {
  const j = JSON.parse(readFileSync(path.resolve("tools-hidden.json"), "utf8"));
  if (Array.isArray(j.hidden)) for (const n of j.hidden) hidden.add(String(n));
} catch { /* ignore */ }
const files = readdirSync(dir).filter((f) => f.endsWith(".js")).sort();
const groups = new Map();
let total = 0;
for (const f of files) {
  const mod = await import(pathToFileURL(path.join(dir, f)).href);
  if (hidden.has(mod.name)) continue;
  const p = mod.name.slice(0, 4);
  if (!groups.has(p)) groups.set(p, []);
  groups.get(p).push(mod.name);
  total += 1;
}
const sorted = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
console.log(`工具总数 ${total}，前缀 ${sorted.length} 种\n`);
for (const [p, names] of sorted) {
  console.log(`${p}\t${names.length}\t${names.slice(0, 6).join(", ")}${names.length > 6 ? " …" : ""}`);
}
