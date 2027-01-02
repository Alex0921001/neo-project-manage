import http from "../index.js";

/** 代码管理接口模块（代码仓库登记 / 命令 / git）；返回业务 JSON { ok, data?, error? } */

// ===== 仓库登记 =====

export function listCodeRepos(opts = {}) {
  return http.get("api/code/repos", opts);
}

/** 批量登记：items = [{ alias, path, projectSetId, projectIds, customerIds, remark }] */
export function createCodeRepos(items, opts = {}) {
  return http.post("api/code/repos", { items }, opts);
}

export function updateCodeRepo(id, data, opts = {}) {
  return http.put(`api/code/repos/${id}`, data, opts);
}

export function deleteCodeRepo(id, opts = {}) {
  return http.delete(`api/code/repos/${id}`, opts);
}

// ===== 仓库命令 =====

export function listCodeCommands(repoId, opts = {}) {
  return http.get(`api/code/repos/${repoId}/commands`, opts);
}

export function addCodeCommand(repoId, data, opts = {}) {
  return http.post(`api/code/repos/${repoId}/commands`, data, opts);
}

export function updateCodeCommand(repoId, commandId, data, opts = {}) {
  return http.put(`api/code/repos/${repoId}/commands/${commandId}`, data, opts);
}

export function deleteCodeCommand(repoId, commandId, opts = {}) {
  return http.delete(`api/code/repos/${repoId}/commands/${commandId}`, opts);
}

/** 执行命令：shell = "cmd" | "powershell" */
export function runCodeCommand(repoId, commandId, shell, opts = {}) {
  return http.post(`api/code/repos/${repoId}/commands/${commandId}/run`, { shell }, opts);
}

// ===== Git =====

export function getCodeGitLog(repoId, opts = {}) {
  return http.get(`api/code/repos/${repoId}/git`, opts);
}

export function commitCodeRepo(repoId, message, opts = {}) {
  return http.post(`api/code/repos/${repoId}/git/commit`, { message }, opts);
}

// ===== 项目 / 客户 关联 =====

export function listProjectCodeRepos(projectId, opts = {}) {
  return http.get(`api/projects/${projectId}/code-repos`, opts);
}

export function setProjectCodeRepos(projectId, codeRepoIds, opts = {}) {
  return http.put(`api/projects/${projectId}/code-repos`, { codeRepoIds }, opts);
}

export function listCustomerCodeRepos(customerId, opts = {}) {
  return http.get(`api/customers/${customerId}/code-repos`, opts);
}

export function setCustomerCodeRepos(customerId, codeRepoIds, opts = {}) {
  return http.put(`api/customers/${customerId}/code-repos`, { codeRepoIds }, opts);
}

// ===== 打开文件夹（宿主能力，dir=1 直接打开目录） =====
export function openCodeFolder(path, opts = {}) {
  return http.get("api/open-folder", { params: { path, dir: "1" }, silent: true, ...opts });
}
