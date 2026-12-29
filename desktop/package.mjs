import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const STAGE = path.join(__dirname, "app-stage");
const RELEASE = path.join(__dirname, "release");

const log = (...a) => console.log("[package]", ...a);
const cp = (src, dest) => fs.cpSync(src, dest, { recursive: true });
const rm = (p) => fs.rmSync(p, { recursive: true, force: true });

// 1) 重新构建桌面 UI
log("构建桌面 UI ...");
execFileSync(process.execPath, [path.join(__dirname, "build-ui.mjs")], { stdio: "inherit" });

// 2) 组装 stage 应用目录（保持 desktop/ + 共享源码的层次，开发与打包路径一致）
log("组装 app-stage ...");
rm(STAGE);
fs.mkdirSync(path.join(STAGE, "desktop"), { recursive: true });

for (const f of ["main.js", "server.js", "config.js", "preload.cjs"]) {
  fs.copyFileSync(path.join(__dirname, f), path.join(STAGE, "desktop", f));
}
cp(path.join(__dirname, "ui-dist"), path.join(STAGE, "desktop", "ui-dist"));

for (const dir of ["lib", "routes", "tools", "mcp-server", "icons", "docs", "skills"]) {
  const src = path.join(ROOT, dir);
  if (fs.existsSync(src)) {
    cp(src, path.join(STAGE, dir));
  }
}
if (fs.existsSync(path.join(STAGE, "lib", "vendor"))) rm(path.join(STAGE, "lib", "vendor"));
if (fs.existsSync(path.join(STAGE, "lib", "node_modules"))) rm(path.join(STAGE, "lib", "node_modules"));
for (const f of ["tools-hidden.json", "manifest.json"]) {
  const src = path.join(ROOT, f);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(STAGE, f));
}
fs.mkdirSync(path.join(STAGE, "assets"), { recursive: true });
fs.copyFileSync(path.join(ROOT, "v2", "assets", "icon.png"), path.join(STAGE, "assets", "icon.png"));

// 3) 生成 stage package.json（保留桌面版依赖；main 指向 desktop/main.js；写入 electron-builder 配置）
const desktopPkg = JSON.parse(fs.readFileSync(path.join(__dirname, "package.json"), "utf-8"));
let electronVersion = "45.8.2";
try {
  electronVersion = JSON.parse(fs.readFileSync(path.join(__dirname, "node_modules", "electron", "package.json"), "utf-8")).version || electronVersion;
} catch { /* 用默认 */ }
const stagePkg = {
  name: "neo-project-manage-desktop",
  productName: "项目管理",
  version: desktopPkg.version || "0.1.0",
  private: true,
  type: "module",
  description: "项目管理桌面版（Electron 壳 + 本地服务）",
  author: "小鹏哥",
  main: "desktop/main.js",
  dependencies: desktopPkg.dependencies,
  devDependencies: { electron: desktopPkg.devDependencies?.electron },
  build: {
    appId: "com.neopm.desktop",
    productName: "项目管理",
    electronVersion,
    asar: false,
    directories: { output: "../release" },
    files: ["**/*", "!desktop/app-stage/**", "!release/**"],
    win: {
      target: [{ target: "nsis", arch: ["x64"] }],
      icon: "assets/icon.png",
      artifactName: "neo-project-manage-setup-${version}.${ext}",
      executableName: "neo-project-manage",
      signAndEditExecutable: false,
    },
    nsis: {
      oneClick: false,
      perMachine: false,
      allowToChangeInstallationDirectory: true,
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
      shortcutName: "项目管理",
      uninstallDisplayName: "项目管理",
      deleteAppDataOnUninstall: false,
    },
  },
};
fs.writeFileSync(path.join(STAGE, "package.json"), JSON.stringify(stagePkg, null, 2), "utf-8");

// 4) 安装 stage 生产依赖（只装 hono / @hono/node-server）
log("安装 stage 生产依赖 ...");
execFileSync("npm", ["install", "--omit=dev", "--no-audit", "--no-fund", "--ignore-scripts"], {
  cwd: STAGE,
  stdio: "inherit",
  shell: process.platform === "win32",
});

// 5) electron-builder 打包 NSIS 安装包（复用已下载的 Electron 二进制）
log("electron-builder 打包 ...");
const builderCli = path.join(__dirname, "node_modules", "electron-builder", "out", "cli", "cli.js");
const electronDist = path.join(__dirname, "node_modules", "electron", "dist");
execFileSync(process.execPath, [
  builderCli,
  "--win", "nsis",
  "--x64",
  "--publish", "never",
  `--config.electronDist=${electronDist}`,
], {
  cwd: STAGE,
  stdio: "inherit",
});

log("完成，安装包在:", RELEASE);
