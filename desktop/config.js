import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * 桌面端配置：程序配置位置固定，数据目录可自定义。
 * 配置文件默认 %APPDATA%/neo-project-manage/config.json，
 * 数据目录默认 用户文档/neo-project-manage。
 * 可用 NEO_PM_CONFIG_DIR 覆盖配置目录（测试用）。
 */
export function configDir() {
  if (process.env.NEO_PM_CONFIG_DIR) return process.env.NEO_PM_CONFIG_DIR;
  const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
  return path.join(appData, "neo-project-manage");
}

export function configFile() {
  return path.join(configDir(), "config.json");
}

export function defaultDataDir() {
  if (process.env.NEO_PM_DEFAULT_DATA_DIR) return process.env.NEO_PM_DEFAULT_DATA_DIR;
  return path.join(os.homedir(), "Documents", "neo-project-manage");
}

export function readConfig() {
  try {
    const raw = fs.readFileSync(configFile(), "utf-8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function writeConfig(patch) {
  const dir = configDir();
  fs.mkdirSync(dir, { recursive: true });
  const next = { ...readConfig(), ...patch };
  fs.writeFileSync(configFile(), JSON.stringify(next, null, 2), "utf-8");
  return next;
}

export function resolveDataDir() {
  if (process.env.NEO_PM_DATA_DIR) return process.env.NEO_PM_DATA_DIR;
  const cfg = readConfig();
  return typeof cfg.dataDir === "string" && cfg.dataDir.trim() ? cfg.dataDir : defaultDataDir();
}
