import http from "../index.js";

/** 桌面端专属管理接口（仅 Electron 本地服务提供） */

export function getDesktopInfo(opts = {}) {
  return http.get("api/desktop/info", { silent: true, ...opts });
}

export function inspectDataDir(path, opts = {}) {
  return http.post("api/desktop/inspect-dir", { path }, { silent: true, ...opts });
}

export function switchDataDir(path, mode, opts = {}) {
  return http.post("api/desktop/switch-dir", { path, mode }, { silent: true, ...opts });
}
