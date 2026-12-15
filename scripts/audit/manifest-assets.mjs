// 校验 manifest 引用的静态文件是否真实存在
// 专防：icon / pageIcon / face.image 路径写错或构建没拷贝 → 宿主取不到图标，
// 侧边栏导航入口直接渲染失败（实际踩过：升级安装后项目管理入口消失）。
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const pkgDir = process.argv[2] || path.join(ROOT, "dist", "neo-project-manage-v2");

if (!existsSync(path.join(pkgDir, "manifest.json"))) {
  console.log(`[manifest-assets] 未找到 ${pkgDir}/manifest.json，跳过（构建产物审计请在 build:v2 之后跑）`);
  process.exit(0);
}

const manifest = JSON.parse(readFileSync(path.join(pkgDir, "manifest.json"), "utf8"));
const refs = [];

if (manifest.icon) refs.push({ where: "icon", rel: manifest.icon });
for (const card of manifest.contributes?.cards || []) {
  if (card.pageIcon) refs.push({ where: `cards.${card.id}.pageIcon`, rel: card.pageIcon });
  if (card.face?.image) refs.push({ where: `cards.${card.id}.face.image`, rel: card.face.image });
}

let errors = 0;
for (const { where, rel } of refs) {
  const abs = path.join(pkgDir, rel);
  if (!existsSync(abs)) {
    console.error(`ERROR ${where} → 文件不存在: ${rel}`);
    errors++;
  } else {
    console.log(`OK    ${where} → ${rel}`);
  }
}

console.log(`\nmanifest 静态资源检查：${refs.length} 项，问题 ${errors} 个`);
process.exit(errors ? 1 : 0);
