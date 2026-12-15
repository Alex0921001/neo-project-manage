/**
 * 项目分组排序回归（node:test）
 * 覆盖：7 个排序键、空开始时间排最后、进度计算口径、默认排序不改顺序
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  sortProjectItems,
  projectProgress,
  PROJECT_SORT_OPTIONS,
  isProjectSort,
} from "../../frontend/src/utils/projectSort.js";

const mk = (id, name, planStart, taskCount = 0, incompleteTaskCount = 0) => ({
  id, name, planStart, taskCount, incompleteTaskCount,
});

const items = [
  mk("a", "Beta 项目", "2026-03-01", 10, 8), // 进度 20%
  mk("b", "Alpha 项目", "", 10, 2),         // 无开始时间，进度 80%
  mk("c", "Gamma 项目", "2026-01-01", 0, 0), // 无任务，进度 0%
];
const ids = (arr) => arr.map((x) => x.id).join(",");

test("排序选项：7 个且键与文案正确", () => {
  assert.deepEqual(
    PROJECT_SORT_OPTIONS.map((o) => o.value),
    ["default", "startAsc", "startDesc", "nameAsc", "nameDesc", "progressAsc", "progressDesc"]
  );
  assert.equal(isProjectSort("progressAsc"), true);
  assert.equal(isProjectSort("nope"), false);
});

test("开始时间升降序：空值始终排最后", () => {
  assert.equal(ids(sortProjectItems(items, "startAsc")), "c,a,b");
  assert.equal(ids(sortProjectItems(items, "startDesc")), "a,c,b");
});

test("项目名称升降序", () => {
  assert.equal(ids(sortProjectItems(items, "nameAsc")), "b,a,c");
  assert.equal(ids(sortProjectItems(items, "nameDesc")), "c,a,b");
});

test("完成进度升降序", () => {
  assert.equal(projectProgress(items[0]), 20);
  assert.equal(projectProgress(items[1]), 80);
  assert.equal(projectProgress(items[2]), 0);
  assert.equal(ids(sortProjectItems(items, "progressAsc")), "c,a,b");
  assert.equal(ids(sortProjectItems(items, "progressDesc")), "b,a,c");
});

test("默认排序/非法排序键：原样返回且不改动原数组", () => {
  const before = ids(items);
  assert.equal(ids(sortProjectItems(items, "default")), before);
  assert.equal(ids(sortProjectItems(items, "whatever")), before);
  assert.equal(ids(items), before, "原数组不被修改");
});
