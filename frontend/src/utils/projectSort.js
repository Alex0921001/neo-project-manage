/**
 * 项目列表分组排序（状态分组配置项 sort 共用）
 *
 * 排序键与后端 lib/domain/settings.js 的 PROJECT_STATUS_SORTS 保持一致。
 * 「默认排序」沿用原有行为：未归档组按收藏置顶 + 创建时间倒序；已归档组按归档时间倒序。
 * 其余排序为显式排序，空值（无开始时间）无论升降序都排最后。
 */

export const DEFAULT_PROJECT_SORT = "default";

export const PROJECT_SORT_OPTIONS = [
  { value: "default", label: "默认排序" },
  { value: "startAsc", label: "开始时间升序" },
  { value: "startDesc", label: "开始时间降序" },
  { value: "nameAsc", label: "项目名称升序" },
  { value: "nameDesc", label: "项目名称降序" },
  { value: "progressAsc", label: "完成进度升序" },
  { value: "progressDesc", label: "完成进度降序" },
];

const VALID_SORTS = new Set(PROJECT_SORT_OPTIONS.map((o) => o.value));

export function isProjectSort(value) {
  return VALID_SORTS.has(value);
}

/** 项目完成进度百分比（与 ProjectCard 的 progressPercent 口径一致）：已完成任务 / 总任务 */
export function projectProgress(p) {
  const total = p?.taskCount || 0;
  if (!total) return 0;
  const done = total - (p?.incompleteTaskCount || 0);
  return Math.round((done / total) * 100);
}

/** 开始时间比较：空值（无 planStart）无论升降序都排最后 */
function cmpStart(a, b, dir) {
  const x = a?.planStart || "";
  const y = b?.planStart || "";
  if (!x && !y) return 0;
  if (!x) return 1;
  if (!y) return -1;
  if (x === y) return 0;
  return x < y ? -dir : dir;
}

/**
 * 按排序键排序一组项目（返回新数组，不改原数组）
 * @param {Array} items 项目列表
 * @param {string} sortKey PROJECT_SORT_OPTIONS 的 value
 * @returns {Array}
 */
export function sortProjectItems(items, sortKey) {
  const list = (items || []).slice();
  if (!isProjectSort(sortKey) || sortKey === DEFAULT_PROJECT_SORT) return list;

  switch (sortKey) {
    case "startAsc":
      return list.sort((a, b) => cmpStart(a, b, 1));
    case "startDesc":
      return list.sort((a, b) => cmpStart(a, b, -1));
    case "nameAsc":
      return list.sort((a, b) => String(a?.name || "").localeCompare(String(b?.name || ""), "zh-CN"));
    case "nameDesc":
      return list.sort((a, b) => String(b?.name || "").localeCompare(String(a?.name || ""), "zh-CN"));
    case "progressAsc":
      return list.sort((a, b) => projectProgress(a) - projectProgress(b));
    case "progressDesc":
      return list.sort((a, b) => projectProgress(b) - projectProgress(a));
    default:
      return list;
  }
}
