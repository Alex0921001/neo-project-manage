import http from "../index.js";

/** 项目集接口模块（只读：项目集数据来自字典内置分类 project_set，增删改走字典接口） */

export function listProjectSets(params = {}, opts = {}) {
  return http.get("api/project-sets", { params, ...opts });
}
