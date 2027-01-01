import http from "../index.js";

/** 数据导入导出接口模块（zip 压缩包，经 JSON base64 传输） */

export function exportData(parts, opts = {}) {
  return http.post("api/data/export", { parts }, { silent: true, ...opts });
}

/**
 * 导入压缩包
 * @param {{base64: string, filename?: string, kb?: "auto"|"use"|"skip"}} payload
 */
export function importData(payload, opts = {}) {
  return http.post("api/data/import", payload, { silent: true, ...opts });
}
