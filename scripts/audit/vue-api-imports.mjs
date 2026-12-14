// 扫描 vue 单文件组件的 <script setup> 块，找出用了但没 import 的 Vue API。
// 目的是防「构建通过但运行时 ReferenceError」这类白屏问题：Vue 的编译不做未定义检查。
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";

const VUE_APIS = [
  "ref", "reactive", "computed", "watch", "watchEffect", "watchPostEffect",
  "onMounted", "onBeforeUnmount", "onUnmounted", "onBeforeMount", "onActivated",
  "onDeactivated", "onErrorCaptured", "nextTick", "toRefs", "toRef", "toRaw",
  "provide", "inject", "defineAsyncComponent", "markRaw", "shallowRef", "triggerRef",
  "h", "resolveComponent", "useSlots", "useAttrs", "getCurrentInstance",
];
// 编译器宏无需导入（defineProps / defineEmits / defineExpose / withDefaults），不计入检查
const COMPILER_MACROS = new Set(["defineProps", "defineEmits", "defineExpose", "withDefaults"]);

const files = execSync('git ls-files "frontend/src/**/*.vue"', { encoding: "utf8" })
  .split("\n").map((s) => s.trim()).filter(Boolean);

let errors = 0;
for (const f of files) {
  const src = readFileSync(f, "utf8");
  // 只取 <script setup> 块
  const m = src.match(/<script setup[^>]*>([\s\S]*?)<\/script>/);
  if (!m) continue;
  const script = m[1];

  // 已声明/导入的标识符
  const declared = new Set();
  for (const vm of script.matchAll(/import\s*\{([^}]+)\}\s*from\s*["']vue["']/g)) {
    vm[1].split(",").forEach((s) => {
      const name = s.trim().split(/\s+as\s+/).pop().trim();
      if (name) declared.add(name);
    });
  }
  for (const vm of script.matchAll(/import\s+(\w+)\s+from/g)) declared.add(vm[1]);
  // 本地声明（const/let/var/function）
  for (const vm of script.matchAll(/\b(?:const|let|var)\s+(\w+)/g)) declared.add(vm[1]);
  for (const vm of script.matchAll(/\bfunction\s+(\w+)/g)) declared.add(vm[1]);

  const used = VUE_APIS.filter((api) => {
    if (COMPILER_MACROS.has(api) || declared.has(api)) return false;
    // 出现在调用位置才判定为「用了」（排除注释与字符串里的误判）
    const re = new RegExp(`(^|[^.\\w])${api}\\s*\\(`, "m");
    return re.test(script);
  });

  if (used.length) {
    console.error(`ERROR ${f}\n  未导入但已使用的 Vue API: ${used.join(", ")}`);
    errors++;
  }
}

console.log(`\n检查 ${files.length} 个 .vue 文件，问题 ${errors} 个`);
process.exit(errors ? 1 : 0);
