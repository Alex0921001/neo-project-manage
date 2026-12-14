// 统计工具名前 4 字符前缀分布，用于刷新 SKILL.md 的前缀表
import { readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";

const dir = path.resolve("tools");
const files = readdirSync(dir).filter((f) => f.endsWith(".js")).sort();
const groups = new Map();
for (const f of files) {
  const mod = await import(pathToFileURL(path.join(dir, f)).href);
  const p = mod.name.slice(0, 4);
  if (!groups.has(p)) groups.set(p, []);
  groups.get(p).push(mod.name);
}
const sorted = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
console.log(`工具总数 ${files.length}，前缀 ${sorted.length} 种\n`);
for (const [p, names] of sorted) {
  console.log(`${p}\t${names.length}\t${names.slice(0, 6).join(", ")}${names.length > 6 ? " …" : ""}`);
}
