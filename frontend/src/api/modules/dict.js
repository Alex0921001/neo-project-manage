import http from "../index.js";

/** 通用字典接口模块：分类（dict_categories）+ 明细（dict_items）；返回业务 JSON { ok, data?, error? } */

export function listDictCategories(opts = {}) {
  return http.get("api/dicts/categories", { silent: true, ...opts });
}

export function createDictCategory(data, opts = {}) {
  return http.post("api/dicts/categories", data, opts);
}

export function updateDictCategory(id, data, opts = {}) {
  return http.put(`api/dicts/categories/${id}`, data, opts);
}

export function deleteDictCategory(id, opts = {}) {
  return http.delete(`api/dicts/categories/${id}`, opts);
}

export function reorderDictCategories(ids, opts = {}) {
  return http.post("api/dicts/categories/reorder", { ids }, opts);
}

export function listDictItems(params = {}, opts = {}) {
  return http.get("api/dicts/items", { params, silent: true, ...opts });
}

export function createDictItem(data, opts = {}) {
  return http.post("api/dicts/items", data, opts);
}

export function updateDictItem(id, data, opts = {}) {
  return http.put(`api/dicts/items/${id}`, data, opts);
}

export function deleteDictItem(id, opts = {}) {
  return http.delete(`api/dicts/items/${id}`, opts);
}

export function reorderDictItems(ids, opts = {}) {
  return http.post("api/dicts/items/reorder", { ids }, opts);
}
