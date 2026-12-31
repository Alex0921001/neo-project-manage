import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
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
if (fs.existsSync(path.join(__dirname, "assets"))) {
  cp(path.join(__dirname, "assets"), path.join(STAGE, "desktop", "assets"));
}
if (fs.existsSync(path.join(__dirname, "build"))) {
  cp(path.join(__dirname, "build"), path.join(STAGE, "desktop", "build"));
}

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
const iconPng = path.join(__dirname, "assets", "icon.png");
const iconIco = path.join(__dirname, "assets", "icon.ico");
fs.copyFileSync(fs.existsSync(iconPng) ? iconPng : path.join(ROOT, "v2", "assets", "icon.png"), path.join(STAGE, "assets", "icon.png"));
if (fs.existsSync(iconIco)) fs.copyFileSync(iconIco, path.join(STAGE, "assets", "icon.ico"));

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
      icon: "assets/icon.ico",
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
      installerIcon: "assets/icon.ico",
      uninstallerIcon: "assets/icon.ico",
      installerHeaderIcon: "assets/icon.ico",
      include: "desktop/build/installer.nsh",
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

// 5) 先打包未压缩目录（跳过资源编辑），手动写入 exe 图标与版本信息，再生成 NSIS 安装包
log("electron-builder 打包未压缩目录 ...");
const builderCli = path.join(__dirname, "node_modules", "electron-builder", "out", "cli", "cli.js");
const electronDist = path.join(__dirname, "node_modules", "electron", "dist");
execFileSync(process.execPath, [
  builderCli,
  "--win", "--dir",
  "--x64",
  "--publish", "never",
  `--config.electronDist=${electronDist}`,
], {
  cwd: STAGE,
  stdio: "inherit",
});

// 5.1) 写入 exe 图标 / 版本资源（resedit）
log("写入 exe 图标与版本信息 ...");
patchExe(
  path.join(RELEASE, "win-unpacked", "neo-project-manage.exe"),
  path.join(STAGE, "assets", "icon.ico"),
  stagePkg.version
);

// 5.1.5) 补沙箱读权限：Electron 45 的沙箱进程要求安装目录对 ALL APPLICATION PACKAGES 可读，
// 缺失时启动即 FATAL（install_dir_access.cc）。目标目录继承自父级 ACL，父目录缺该条目就会踩到。
grantSandboxRead(path.join(RELEASE, "win-unpacked"));

// 5.2) 基于已修补的未压缩目录生成 NSIS 安装包
log("生成 NSIS 安装包 ...");
execFileSync(process.execPath, [
  builderCli,
  "--win", "nsis",
  "--x64",
  "--publish", "never",
  `--prepackaged=${path.join(RELEASE, "win-unpacked")}`,
  `--config.electronDist=${electronDist}`,
], {
  cwd: STAGE,
  stdio: "inherit",
});

log("完成，安装包在:", RELEASE);

/** 给目录授予 ALL APPLICATION PACKAGES 读权限（S-1-15-2-1），失败只告警不阻断 */
function grantSandboxRead(dir) {
  if (process.platform !== "win32") return;
  try {
    execFileSync("icacls", [dir, "/grant", "*S-1-15-2-1:(OI)(CI)(RX)"], { stdio: "pipe" });
  } catch (e) {
    log(`grantSandboxRead 失败（不影响打包，安装时由安装器补授权）: ${e.message}`);
  }
}

function patchExe(exePath, icoPath, version) {
  const require = createRequire(import.meta.url);
  const { NtExecutable, NtExecutableResource, Resource, Data } = require("resedit");
  const buffer = fs.readFileSync(exePath);
  const exe = NtExecutable.from(buffer);
  const res = NtExecutableResource.from(exe);
  const viList = Resource.VersionInfo.fromEntries(res.entries);
  const vi = viList.length ? viList[0] : Resource.VersionInfo.createEmpty();
  const langs = vi.getAllLanguagesForStringValues();
  const lang = langs.length ? langs[0] : { lang: 0x0409, codepage: 1200 };
  const v4 = `${version.split(".").slice(0, 3).join(".")}.0`;
  vi.setStringValues(lang, {
    FileDescription: "项目管理",
    ProductName: "项目管理",
    CompanyName: "小鹏哥",
    FileVersion: version,
    ProductVersion: version,
    OriginalFilename: "neo-project-manage.exe",
    InternalName: "neo-project-manage",
  });
  vi.setFileVersion(v4);
  vi.setProductVersion(v4);
  vi.outputToResourceEntries(res.entries);
  const iconFile = Data.IconFile.from(fs.readFileSync(icoPath));
  Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, lang.lang, iconFile.icons.map((i) => i.data));
  res.outputResource(exe);
  const patched = Buffer.from(exe.generate());
  // 刚由 electron-builder 拷贝出来的 exe 可能被系统安全扫描短暂占用，重试写入
  let lastErr = null;
  for (let i = 0; i < 30; i += 1) {
    try {
      fs.writeFileSync(exePath, patched);
      return;
    } catch (e) {
      lastErr = e;
      log(`写 exe 被占用，等待重试 (${i + 1}/30): ${e.code || e.message}`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 700);
    }
  }
  throw lastErr;
}
