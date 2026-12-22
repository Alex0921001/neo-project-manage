import http from "../index.js";

/** 导图预览接口模块；返回业务 JSON { ok, data?, error? } */

export function getProjectGraph(projectId, opts = {}) {
  return http.get(`api/projects/${projectId}/graph`, opts);
}
