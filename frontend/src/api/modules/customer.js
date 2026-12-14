import http from "../index.js";

/** 客户管理接口模块；返回业务 JSON { ok, data?, error? } */

// ===== 客户 CRUD =====

export function listCustomers(params = {}, opts = {}) {
  return http.get("api/customers", { params, ...opts });
}

export function getCustomer(customerId, opts = {}) {
  return http.get(`api/customers/${customerId}`, opts);
}

export function createCustomer(data, opts = {}) {
  return http.post("api/customers", data, opts);
}

export function updateCustomer(customerId, data, opts = {}) {
  return http.put(`api/customers/${customerId}`, data, opts);
}

export function deleteCustomer(customerId, opts = {}) {
  return http.delete(`api/customers/${customerId}`, opts);
}

// ===== 客户文件登记 =====

export function listCustomerFiles(customerId, params = {}, opts = {}) {
  return http.get(`api/customers/${customerId}/files`, { params, ...opts });
}

export function addCustomerFile(customerId, data, opts = {}) {
  return http.post(`api/customers/${customerId}/files`, data, opts);
}

export function addCustomerFiles(customerId, items, opts = {}) {
  return http.post(`api/customers/${customerId}/files/batch`, { items }, opts);
}

export function deleteCustomerFile(customerId, fileId, opts = {}) {
  return http.delete(`api/customers/${customerId}/files/${fileId}`, opts);
}

// ===== 客户备注 =====

export function listCustomerNotes(customerId, opts = {}) {
  return http.get(`api/customers/${customerId}/notes`, opts);
}

export function createCustomerNote(customerId, data, opts = {}) {
  return http.post(`api/customers/${customerId}/notes`, data, opts);
}

export function updateCustomerNote(customerId, noteId, data, opts = {}) {
  return http.put(`api/customers/${customerId}/notes/${noteId}`, data, opts);
}

export function deleteCustomerNote(customerId, noteId, opts = {}) {
  return http.delete(`api/customers/${customerId}/notes/${noteId}`, opts);
}

// ===== 客户关联项目 =====

export function listCustomerProjects(customerId, opts = {}) {
  return http.get(`api/customers/${customerId}/projects`, opts);
}

// ===== 项目侧客户关联 =====

export function listProjectCustomers(projectId, opts = {}) {
  return http.get(`api/projects/${projectId}/customers`, opts);
}

export function setProjectCustomers(projectId, customerIds, opts = {}) {
  return http.put(`api/projects/${projectId}/customers`, { customerIds }, opts);
}
