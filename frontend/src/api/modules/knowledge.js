import http from "../index.js";
import { resolveAssetUrl } from "../../api.js";

/**
 * 知识库接口模块
 * - 根目录配置 / 列目录 / 读取内容 / 原始文件流 / 新建知识点
 * - 系统文件夹选择窗（两步协议，与 pickFile 一致）
 */

export function getKbConfig(opts = {}) {
  return http.get("api/kb/config", opts);
}

export function setKbConfig(rootDir, opts = {}) {
  return http.post("api/kb/config", { rootDir }, opts);
}

/** 列目录：dir 为相对根目录的 posix 路径（空串=根） */
export function listKb(dir = "", opts = {}) {
  return http.get("api/kb/list", { params: { dir }, ...opts });
}

/** 卡片首屏内容预览（md/docx 返回 html 片段；txt/json/html 返回文本缩略） */
export function previewKb(path, opts = {}) {
  return http.get("api/kb/preview", { params: { path }, ...opts });
}

/** 读文本 / md 渲染 / docx 解析内容 */
export function readKb(path, opts = {}) {
  return http.get("api/kb/read", { params: { path }, ...opts });
}

/** 新建知识点（md / html 文件直接写入 dir 目录） */
export function createKb(data, opts = {}) {
  return http.post("api/kb/create", data, opts);
}

/** 原始文件流 URL（图片 / PDF / HTML iframe 用，自动带宿主凭据） */
export function kbRawUrl(rel) {
  return resolveAssetUrl(`api/kb/raw?path=${encodeURIComponent(rel)}`);
}

/** 打开文件夹本身（不是定位选中）：dir=1 让后端直接 explorer 打开该目录 */
export function openFolderDirect(path) {
  return http.get("api/open-folder", { params: { path, dir: "1" }, silent: true });
}

/**
 * 系统文件夹选择窗（两步协议轮询）
 * 返回形态与 pickFile 一致：{ ok: true, paths } 或 { ok: false, error }
 */
export async function pickFolder() {
  let started;
  try {
    started = await http.get("api/pick-folder/start", { silent: true });
  } catch (e) {
    return { ok: false, error: e.message };
  }
  if (!started?.ok || !started.id) {
    return { ok: false, error: started?.error || "打开文件夹选择窗口失败" };
  }
  const deadline = Date.now() + 5 * 60 * 1000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 600));
    const res = await http.get("api/pick-folder/result", { params: { id: started.id }, silent: true });
    if (!res) continue;
    if (res.ok && res.pending) continue;
    return res;
  }
  return { ok: false, error: "等待选择文件夹超时，请重试" };
}
