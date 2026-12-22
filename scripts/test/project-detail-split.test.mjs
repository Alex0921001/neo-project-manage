/**
 * 项目详情接口拆分回归测试：
 * - getProjectOverview：仅项目字段 + stats（含 verificationCount / auditCount / requirementCount），不含分支数组
 * - getProjectTaskTree：任务树（含 subtasks / annotations / fileRefs / planRefs）
 * - listNotes：备注列表（倒序）
 * - getProjectGraph：导图聚合最小字段
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { createDataAccess } from "../../lib/data.js";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "neo-pm-split-"));
let data;

before(() => { data = createDataAccess(tmpDir); });
after(() => { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ } });

test("getProjectOverview：只返回项目字段 + stats，不含分支数组", () => {
  const proj = data.createProject({ name: "拆分测试项目" });
  const overview = data.getProjectOverview(proj.id);
  assert.ok(overview.id);
  assert.equal(overview.name, "拆分测试项目");
  assert.ok(overview.stats, "应有 stats");
  for (const key of ["tasks", "files", "folders", "notes", "requirements", "plans"]) {
    assert.equal(overview[key], undefined, `详情不应内嵌 ${key}`);
  }
  for (const key of ["taskCount", "incompleteTaskCount", "requirementCount", "planCount", "verificationCount", "fileCount", "noteCount", "auditCount"]) {
    assert.equal(typeof overview.stats[key], "number", `stats.${key} 应为数字`);
  }
  assert.equal(overview.stats.taskCount, 0);
  assert.equal(overview.stats.verificationCount, 0);
  assert.equal(data.getProjectOverview("no-such-project"), null);
});

test("getProjectTaskTree：返回任务树并带统计更新；listNotes 倒序齐全", () => {
  const proj = data.createProject({ name: "树与备注" });
  const t1 = data.createTask(proj.id, { name: "任务1" });
  const t2 = data.createTask(proj.id, { name: "子任务1", parentTaskId: t1.id });
  data.createAnnotation(proj.id, t2.id, { content: "批注A" });
  data.createAnnotation(proj.id, t2.id, { content: "批注B" });

  const tree = data.getProjectTaskTree(proj.id);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].id, t1.id);
  assert.equal(tree[0].subtasks.length, 1);
  assert.equal(tree[0].subtasks[0].id, t2.id);
  assert.equal(tree[0].subtasks[0].annotations.length, 2);
  assert.ok(Array.isArray(tree[0].subtasks[0].fileRefs));
  assert.ok(Array.isArray(tree[0].subtasks[0].planRefs));
  assert.equal(data.getProjectTaskTree("no-such-project"), null);

  data.createNote(proj.id, { content: "<p>备注一</p>" });
  data.createNote(proj.id, { content: "<p>备注二</p>" });
  const notes = data.listNotes(proj.id);
  assert.equal(notes.length, 2);
  assert.ok(notes[0].id && notes[0].content && notes[0].createdAt !== undefined);

  const overview = data.getProjectOverview(proj.id);
  assert.equal(overview.stats.taskCount, 2);
  assert.equal(overview.stats.incompleteTaskCount, 2);
  assert.equal(overview.stats.noteCount, 2);
  assert.ok(overview.stats.auditCount >= 1, "创建操作应写审计");
});

test("getProjectGraph：六类分支最小字段齐全（任务带批注计数）", () => {
  const proj = data.createProject({ name: "导图项目" });
  const t1 = data.createTask(proj.id, { name: "任务1", description: "<p>第一行<br>第二行</p>" });
  const t2 = data.createTask(proj.id, { name: "子任务1", parentTaskId: t1.id });
  data.createAnnotation(proj.id, t2.id, { content: "待确认批注" });
  const confirmed = data.createAnnotation(proj.id, t2.id, { content: "已确认批注" });
  data.confirmAnnotations(proj.id, { ids: [confirmed.id] });
  data.createRequirement(proj.id, { name: "需求1", priority: "P2" });
  data.createPlan(proj.id, "方案1", "<p>内容</p>");
  data.createVerification(proj.id, { name: "验证1" });
  data.createNote(proj.id, { content: "<p>备注正文</p>" });

  const g = data.getProjectGraph(proj.id);
  assert.equal(g.project.id, proj.id);
  assert.ok(g.project.displayStatus);
  assert.equal(g.tasks.length, 1);
  assert.equal(g.tasks[0].annotationCount, 0, "顶层任务本身无批注");
  assert.equal(g.tasks[0].description.includes("<"), false, "描述应为纯文本");
  const sub = g.tasks[0].subtasks[0];
  assert.equal(sub.annotationCount, 2);
  assert.equal(sub.pendingAnnotationCount, 1);
  assert.equal(g.requirements.length, 1);
  assert.equal(g.requirements[0].name, "需求1");
  assert.equal(g.requirements[0].description, undefined, "需求只给最小字段");
  assert.equal(g.plans.length, 1);
  assert.equal(g.plans[0].title, "方案1");
  assert.equal(g.verifications.length, 1);
  assert.deepEqual(g.verifications[0].progress, { total: 0, done: 0 });
  assert.equal(g.notes.length, 1);
  assert.ok(g.notes[0].content.includes("备注正文"), "备注需给全量内容");
  assert.ok(Array.isArray(g.files));
  assert.equal(data.getProjectGraph("no-such-project"), null);
});
