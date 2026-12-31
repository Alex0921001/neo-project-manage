/**
 * 临时任务画布便签字段测试（临时库，不触碰真实数据）
 * 覆盖：空白内容 / 坐标尺寸层级落库 / 富文本清理与纯文本派生 / 任意状态删除
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { createDataAccess } from "../../lib/data.js";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "neo-pm-quick-canvas-test-"));
let data;

before(() => { data = createDataAccess(tmpDir); });
after(() => { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ } });

test("临时任务画布便签：空白内容 / 布局落库 / 富文本清理 / 任意状态删除", () => {
  // 1. 空白便签 + 坐标尺寸层级（过小宽高被夹到下限）
  const blank = data.createQuickTask({ content: "", contentHtml: "", x: 120, y: 80, width: 100, height: 90, zIndex: 7 });
  assert.equal(blank.content, "");
  assert.equal(blank.contentHtml, "");
  assert.equal(blank.x, 120);
  assert.equal(blank.y, 80);
  assert.equal(blank.width, 220);
  assert.equal(blank.height, 160);
  assert.equal(blank.zIndex, 7);

  // 2. 富文本清理：脚本 / 事件 / 非白名单标签被清掉，合法格式与 data 图片保留
  const html = '<div onclick="x()"><b>重点</b><script>alert(1)</script><img src="data:image/png;base64,AAAA" onerror="x()"><span>文字</span></div>';
  const rich = data.updateQuickTask(blank.id, { content: "重点文字", contentHtml: html });
  assert.ok(rich.contentHtml.includes("<b>重点</b>"));
  assert.ok(rich.contentHtml.includes('<img src="data:image/png;base64,AAAA">'));
  assert.ok(!/script|onclick|onerror/i.test(rich.contentHtml));
  assert.equal(rich.content, "重点文字");

  // 3. 仅传 contentHtml 时派生纯文本
  const derived = data.updateQuickTask(blank.id, { contentHtml: "<ul><li>条目一</li><li>条目二</li></ul>" });
  assert.match(derived.content, /条目一/);
  assert.match(derived.content, /条目二/);

  // 4. 纯文本更新（工具/旧接口）清空富文本，允许清空为空白
  const plain = data.updateQuickTask(blank.id, { content: "" });
  assert.equal(plain.content, "");
  assert.equal(plain.contentHtml, "");

  // 5. 位置与尺寸更新
  const moved = data.updateQuickTask(blank.id, { x: 500, y: 300, width: 420, height: 360, zIndex: 12 });
  assert.deepEqual(
    { x: moved.x, y: moved.y, width: moved.width, height: moved.height, zIndex: moved.zIndex },
    { x: 500, y: 300, width: 420, height: 360, zIndex: 12 }
  );

  // 6. 已归档也允许直接删除（便签本身；不影响其它数据）
  data.updateQuickTask(blank.id, { action: "complete" });
  data.archiveQuickTask(blank.id);
  const archived = data.listArchivedQuickTasks({ page: 1, pageSize: 10 }).items.find((t) => t.id === blank.id);
  assert.ok(archived);
  assert.equal(data.deleteQuickTask(blank.id), true);
  assert.equal(data.listQuickTasks().find((t) => t.id === blank.id), undefined);
  assert.equal(data.listArchivedQuickTasks({ page: 1, pageSize: 10 }).items.find((t) => t.id === blank.id), undefined);

  // 7. 撤回删除：用删除前快照恢复，保留 id / 状态 / 富文本 / 布局 / 时间字段
  const restoreSnap = {
    id: blank.id,
    content: archived.content,
    contentHtml: moved.contentHtml,
    status: "archived",
    x: 500, y: 300, width: 420, height: 360, zIndex: 12,
    doneAt: archived.doneAt,
    archivedAt: archived.archivedAt,
    createdAt: archived.createdAt,
  };
  const restored = data.restoreQuickTask(restoreSnap);
  assert.equal(restored.id, blank.id);
  assert.equal(restored.status, "archived");
  assert.equal(restored.contentHtml, moved.contentHtml);
  assert.deepEqual(
    { x: restored.x, y: restored.y, width: restored.width, height: restored.height, zIndex: restored.zIndex },
    { x: 500, y: 300, width: 420, height: 360, zIndex: 12 }
  );
  assert.equal(restored.createdAt, archived.createdAt);
  assert.equal(restored.archivedAt, archived.archivedAt);
  assert.throws(() => data.restoreQuickTask(restored), /已存在/);

  // 8. 颜色：空值跟随状态默认色；可保存合法颜色；撤回保留颜色；非法值拒绝
  assert.equal(restored.color, "");
  const colored = data.updateQuickTask(restored.id, { color: "pink" });
  assert.equal(colored.color, "pink");
  assert.equal(data._db.prepare("SELECT color FROM quick_tasks WHERE id = ?").get(restored.id).color, "pink");
  assert.throws(() => data.updateQuickTask(restored.id, { color: "black" }), /无效的便签颜色/);
  const cleared = data.updateQuickTask(restored.id, { color: "" });
  assert.equal(cleared.color, "");
  const coloredTask = data.createQuickTask({ content: "蓝色便签", color: "blue" });
  assert.equal(coloredTask.color, "blue");
  const restoredColor = data.restoreQuickTask({ ...coloredTask, id: "restore-color-test" });
  assert.equal(restoredColor.color, "blue");

  // 9. 完成 / 撤销时清除自定义颜色，回到状态默认色
  const resetTask = data.createQuickTask({ content: "颜色重置", color: "purple" });
  const doneTask = data.updateQuickTask(resetTask.id, { action: "complete" });
  assert.equal(doneTask.status, "done");
  assert.equal(doneTask.color, "");
  data.updateQuickTask(resetTask.id, { color: "pink" });
  const reopenedTask = data.updateQuickTask(resetTask.id, { action: "reopen" });
  assert.equal(reopenedTask.status, "active");
  assert.equal(reopenedTask.color, "");

  // 10. 撤销归档：归档态恢复到已完成；已转正恢复为已转正，保留正式任务关联
  data.updateQuickTask(resetTask.id, { action: "complete" });
  data.archiveQuickTask(resetTask.id);
  const undone = data.unarchiveQuickTask(resetTask.id);
  assert.equal(undone.status, "done");
  assert.equal(undone.archivedAt, null);
  assert.ok(undone.doneAt);
  assert.equal(data.listQuickTasks().some((t) => t.id === resetTask.id), true);
  assert.equal(data.listArchivedQuickTasks({ page: 1, pageSize: 10 }).items.some((t) => t.id === resetTask.id), false);
  assert.throws(() => data.unarchiveQuickTask(resetTask.id), /仅已归档任务可撤销归档/);

  // 11. 转正后删除正式任务：来源便签回退为已完成并清空转化标记
  const proj = data.createProject({ name: "转正回退测试项目" });
  const srcTask = data.createQuickTask({ content: "待转正便签" });
  const conv = data.convertQuickTask(srcTask.id, { projectId: proj.id, name: "转正后的正式任务" });
  assert.equal(conv.quickTask.status, "converted");
  assert.equal(conv.quickTask.convertedTaskId, conv.taskId);
  data.deleteTask(proj.id, conv.taskId);
  const reverted = data.listQuickTasks().find((t) => t.id === srcTask.id);
  assert.equal(reverted.status, "done");
  assert.equal(reverted.convertedTaskId, null);
  assert.equal(reverted.convertedProjectId, null);
});
