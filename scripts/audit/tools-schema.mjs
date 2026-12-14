// 校验所有工具：能被 import、name/description/execute 齐全、parameters 是合法 JSON Schema 结构
import { readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";

const dir = path.resolve("tools");
const files = readdirSync(dir).filter((f) => f.endsWith(".js")).sort();

let errors = 0;
const names = new Map();

for (const f of files) {
  let mod;
  try {
    mod = await import(pathToFileURL(path.join(dir, f)).href);
  } catch (e) {
    console.error(`ERROR ${f}: 加载失败 — ${e.message}`);
    errors++;
    continue;
  }
  if (typeof mod.name !== "string" || !mod.name) { console.error(`ERROR ${f}: 缺少 name`); errors++; continue; }
  if (typeof mod.execute !== "function") { console.error(`ERROR ${f}: 缺少 execute`); errors++; continue; }
  if (!mod.description) { console.error(`ERROR ${f}: 缺少 description`); errors++; }

  // 工具名唯一
  if (names.has(mod.name)) {
    console.error(`ERROR ${f}: 工具名 ${mod.name} 与 ${names.get(mod.name)} 重复`);
    errors++;
  } else names.set(mod.name, f);

  const p = mod.parameters;
  if (!p || p.type !== "object") { console.error(`ERROR ${f}: parameters 必须是 { type: "object" }`); errors++; continue; }
  if (!p.properties || typeof p.properties !== "object") { console.error(`ERROR ${f}: parameters.properties 缺失`); errors++; continue; }

  // required 必须都在 properties 里，且 required 自身是字符串数组
  if (p.required !== undefined) {
    if (!Array.isArray(p.required)) { console.error(`ERROR ${f}: required 必须是数组`); errors++; }
    else {
      for (const k of p.required) {
        if (!p.properties[k]) { console.error(`ERROR ${f}: required 里的 "${k}" 不在 properties 中`); errors++; }
      }
    }
  }

  // 数组元素若声明 required，同样要求字段存在
  for (const [k, v] of Object.entries(p.properties)) {
    if (v.type === "array" && v.items?.type === "object") {
      if (!v.items.properties) { console.error(`ERROR ${f}: ${k}.items 缺少 properties`); errors++; }
      else if (Array.isArray(v.items.required)) {
        for (const r of v.items.required) {
          if (!v.items.properties[r]) { console.error(`ERROR ${f}: ${k}[].${r} 不在 items.properties 中`); errors++; }
        }
      }
    }
  }
}

console.log(`\n工具总数: ${files.length}　唯一名: ${names.size}　问题: ${errors}`);
process.exit(errors ? 1 : 0);
