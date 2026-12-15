// 扫描后端 JS 与 .vue 的 script 块，找出"调用了但没 import"的本地模块标识符。
// 专防：加了 registerXxxRoutes(...) 调用却漏写 import —— 构建不会报错，
// 要等宿主真正加载时才抛 ReferenceError，应用直接起不来（本次真实踩过）。
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..", "..");

const SCAN_DIRS = [
  "routes",
  "lib",
  "tools",
  "mcp-server",
  path.join("frontend", "src"),
];

function walk(dir, out = []) {
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return out;
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist") continue;
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (name.endsWith(".js") || name.endsWith(".mjs") || name.endsWith(".vue")) out.push(full);
  }
  return out;
}

let errors = 0;

for (const dirName of SCAN_DIRS) {
  const dir = path.join(ROOT, dirName);
  for (const file of walk(dir)) {
    let src = readFileSync(file, "utf8");
    // .vue 只取 <script setup> / <script> 块
    if (file.endsWith(".vue")) {
      const m = src.match(/<script[^>]*>([\s\S]*?)<\/script>/);
      if (!m) continue;
      src = m[1];
    }
    // 跳过纯注释行，避免注释里的示例误导
    const code = src.split("\n").filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*")).join("\n");

    // 收集所有 import 进来的本地标识符
    const imported = new Set();
    for (const m of code.matchAll(/import\s+(?:[\w*{}\s,$]+\s+from\s+)?["'](\.\.?\/[^"']+)["']/g)) {
      // 具名导入：import { a, b } from
      const named = m[0].match(/\{([^}]+)\}/);
      if (named) {
        named[1].split(",").forEach((s) => {
          const n = s.trim().split(/\s+as\s+/).pop().trim();
          if (n) imported.add(n);
        });
      }
      // 默认导入：import X from
      const def = m[0].match(/^import\s+(\w+)\s+from/);
      if (def) imported.add(def[1]);
      // namespace：import * as X
      const ns = m[0].match(/\*\s+as\s+(\w+)/);
      if (ns) imported.add(ns[1]);
    }

    // 本地声明的函数/变量（不会是问题）
    const declared = new Set();
    for (const m of code.matchAll(/\b(?:function|const|let|var|class)\s+(\w+)/g)) declared.add(m[1]);

    // 找出形如 registerXxxRoutes(app / createXxx / syncXxx 的调用，但既没 import 也没本地声明
    const suspects = new Set();
    for (const m of code.matchAll(/\b(register[A-Z]\w*|create[A-Z]\w*Module|sync[A-Z]\w*Fts|ensure[A-Z]\w*)\s*\(/g)) {
      const id = m[1];
      if (imported.has(id) || declared.has(id)) continue;
      // 形如 db.xxx() / ctx.xxx()（带点）不算顶层标识符
      const idx = m.index ?? 0;
      if (idx > 0 && code[idx - 1] === ".") continue;
      suspects.add(id);
    }

    if (suspects.size) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      console.error(`ERROR ${rel}`);
      console.error(`  调用了但没 import：${[...suspects].join(", ")}`);
      errors++;
    }
  }
}

console.log(`\n后端 + 前端 import 完整性检查：问题 ${errors} 个`);
process.exit(errors ? 1 : 0);
