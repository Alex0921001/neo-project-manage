import http from "../index.js";

/**
 * 文件资产接口模块
 * 含宿主系统动作（打开文件/文件夹、文件选择器）
 */

// ===== 文件登记 =====

export function listFiles(projectId, params = {}, opts = {}) {
  return http.get(`api/projects/${projectId}/files`, { params, ...opts });
}

export function registerFile(projectId, data, opts = {}) {
  return http.post(`api/projects/${projectId}/files`, data, opts);
}

export function deleteFile(projectId, id, opts = {}) {
  return http.delete(`api/projects/${projectId}/files/${id}`, opts);
}

/** 移动文件到文件夹（folderId 空串=根目录） */
export function moveFile(projectId, id, data, opts = {}) {
  return http.put(`api/projects/${projectId}/files/${id}`, data, opts);
}

// ===== 文件夹 =====

export function listFolders(projectId, params = {}, opts = {}) {
  return http.get(`api/projects/${projectId}/folders`, { params, ...opts });
}

export function createFolder(projectId, data, opts = {}) {
  return http.post(`api/projects/${projectId}/folders`, data, opts);
}

export function updateFolder(projectId, id, data, opts = {}) {
  return http.put(`api/projects/${projectId}/folders/${id}`, data, opts);
}

export function deleteFolder(projectId, id, opts = {}) {
  return http.delete(`api/projects/${projectId}/folders/${id}`, opts);
}

// ===== 宿主系统动作 =====

export function openFile(path) {
  return http.get("api/open-file", { params: { path }, silent: true });
}

export function openFolder(path) {
  return http.get("api/open-folder", { params: { path }, silent: true });
}

/**
 * 系统文件选择器（异步两步走）
 * start 立即返回 id，之后每 600ms 轮询 result，直到用户选完/取消或超时。
 * 不把长请求挂在一次 HTTP 上：AppHost 路由经 RPC 转发默认 30s 超时，等用户选文件很容易超时。
 * 返回形态与原来一致：{ ok: true, paths } 或 { ok: false, error }
 */
export async function pickFile() {
  let started;
  try {
    started = await http.get("api/pick-file/start", { silent: true });
  } catch (e) {
    return { ok: false, error: e.message };
  }
  if (!started?.ok || !started.id) {
    return { ok: false, error: started?.error || "打开文件选择窗口失败" };
  }
  const deadline = Date.now() + 5 * 60 * 1000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 600));
    const res = await http.get("api/pick-file/result", { params: { id: started.id }, silent: true });
    if (!res) continue;
    if (res.ok && res.pending) continue;
    return res;
  }
  return { ok: false, error: "等待选择文件超时，请重试" };
}
