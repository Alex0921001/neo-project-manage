/**
 * neo-project-manage 数据层回归测试（node:test）
 *
 * 用法：node --test scripts/test/
 * 说明：使用临时数据库目录（os.tmpdir()），不触碰 dev/正式数据；跑完自动清理。
 * 覆盖：项目集 / 项目 / 任务树 / 成员契约 / 日期边界 / 批量事务 / 批注 / sanitize / 搜索 / 日历任务
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { createDataAccess } from "../../lib/data.js";

// ===== 临时库 =====
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "neo-pm-test-"));
let data;

before(() => {
  data = createDataAccess(tmpDir);
});
after(() => {
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
});

// ===== 工具 =====
function expectThrow(fn, pattern) {
  assert.throws(fn, (err) => {
    assert.ok(err instanceof Error, "应抛 Error");
    if (pattern) {
      assert.match(String(err.message), pattern, `错误信息应匹配 ${pattern}，实际: ${err.message}`);
    }
    return true;
  });
}

// ===== 1. 字典（含内置「项目集」分类） =====
test("字典：分类/明细 CRUD、唯一性、值可改、引用保护", () => {
  const cats = data.listDictCategories();
  const ps = cats.find((c) => c.code === "project_set");
  assert.ok(ps && ps.builtin, "应内置项目集分类");
  assert.throws(() => data.deleteDictCategory(ps.id), /内置/, "内置分类不可删");

  // 项目集明细（= 原项目集）
  const set = data.createDictItem({ categoryId: ps.id, name: "测试集", value: "test-set" });
  assert.ok(set.id, "应返回 id");
  assert.equal(set.name, "测试集");
  assert.equal(set.value, "test-set");
  // 同分类内 name / value 唯一
  expectThrow(() => data.createDictItem({ categoryId: ps.id, name: "测试集", value: "other-value" }), /已存在/);
  expectThrow(() => data.createDictItem({ categoryId: ps.id, name: "另名字", value: "test-set" }), /已存在/);
  expectThrow(() => data.createDictItem({ categoryId: ps.id, name: "超长项目集名称超过二十个字符测试需要再长一些", value: "v-long" }), /20/);
  expectThrow(() => data.createDictItem({ categoryId: ps.id, name: "  ", value: "v-empty" }), /不能为空/);
  expectThrow(() => data.createDictItem({ categoryId: ps.id, name: "无值", value: "" }), /不能为空/);

  // 值可改（同分类内唯一），名称可改
  const valChanged = data.updateDictItem(set.id, { value: "test-set-2" });
  assert.equal(valChanged.value, "test-set-2");
  assert.equal(valChanged.name, "测试集");
  const another = data.createDictItem({ categoryId: ps.id, name: "另一个集", value: "other-set" });
  expectThrow(() => data.updateDictItem(another.id, { value: "test-set-2" }), /已存在/);
  expectThrow(() => data.updateDictItem(another.id, { value: "" }), /不能为空/);
  data.deleteDictItem(another.id);
  const updated = data.updateDictItem(set.id, { name: "改名集", remark: "备注", enabled: false });
  assert.equal(updated.name, "改名集");
  assert.equal(updated.value, "test-set-2");
  assert.equal(updated.enabled, false);

  // 项目集读取接口从字典读（含停用项）
  const sets = data.listProjectSets();
  assert.ok(sets.some((s) => s.id === set.id && s.name === "改名集"));

  // 自定义分类：增 / 重名拒 / 改名 / 删
  const cat = data.createDictCategory({ name: "优先级" });
  assert.ok(cat.id && cat.code.startsWith("dict_"));
  expectThrow(() => data.createDictCategory({ name: "优先级" }), /已存在/);
  const cat2 = data.updateDictCategory(cat.id, { name: "优先级2" });
  assert.equal(cat2.name, "优先级2");
  const sub = data.createDictItem({ categoryId: cat.id, name: "高", value: "high" });
  expectThrow(() => data.deleteDictCategory(cat.id), /还有 1 条明细/);
  data.deleteDictItem(sub.id);
  data.deleteDictCategory(cat.id);

  // 集下有项目时明细不能删
  data.createProject({ name: "集内项目", projectSetId: set.id });
  expectThrow(() => data.deleteDictItem(set.id), /还有 1 个项目/);
});

// ===== 2. 项目 =====
test("项目：CRUD + 参数校验", () => {
  const p = data.createProject({
    name: "测试项目",
    description: "<p>富文本</p>",
    members: ["张三", "李四"],
    planStart: "2026-08-01",
    planEnd: "2026-08-31",
    status: "进行中",
  });
  assert.ok(p.id);
  assert.deepEqual(p.members, ["张三", "李四"]);

  // 名称校验
  expectThrow(() => data.createProject({ name: "" }), /不能为空/);
  expectThrow(() => data.createProject({ name: "一二三四五六七八九十一二三四五六七八九十X" }), /20/);

  // 非法状态
  expectThrow(() => data.createProject({ name: "X", status: "乱写" }), /status|状态/);

  // 非法日期
  expectThrow(() => data.createProject({ name: "X", planStart: "2026/08/01" }), /日期/);

  // 结束早于开始
  expectThrow(() => data.createProject({ name: "X", planStart: "2026-08-10", planEnd: "2026-08-01" }), /结束|早于/);

  // 更新
  const up = data.updateProject(p.id, { name: "改名项目", status: "已完成" });
  assert.equal(up.name, "改名项目");
  assert.equal(up.status, "已完成");

  // 查询
  const got = data.getProject(p.id);
  assert.ok(got);
  assert.equal(got.name, "改名项目");

  // 删除
  data.deleteProject(p.id);
  assert.equal(data.getProject(p.id), null);
});

// ===== 2b. 收藏（P0-1） =====
test("收藏：创建默认 0 / update 可设 1 / 查询返回 pinned", () => {
  const p = data.createProject({ name: "收藏项目" });
  assert.equal(p.pinned, 0, "创建默认 pinned=0");

  const up = data.updateProject(p.id, { pinned: true });
  assert.equal(up.pinned, true, "update 可设 pinned=1");

  const listed = data.listProjects().find((x) => x.id === p.id);
  assert.equal(listed.pinned, true, "listProjects 返回 pinned");

  const got = data.getProject(p.id);
  assert.equal(got.pinned, true, "getProject 返回 pinned");

  // 取消收藏
  const off = data.updateProject(p.id, { pinned: false });
  assert.equal(off.pinned, false, "update 可取消收藏");
});

// ===== 3. 任务树 =====
test("任务：父子孙树 / 成员契约 / 日期边界 / 级联删除", () => {
  const p = data.createProject({
    name: "树项目",
    members: ["张三", "李四"],
    planStart: "2026-08-01",
    planEnd: "2026-08-31",
  });

  const t1 = data.createTask(p.id, { name: "顶层任务", assignees: ["张三"], startDate: "2026-08-05", endDate: "2026-08-10" });
  assert.ok(t1.id);
  assert.deepEqual(t1.assignees, ["张三"]);

  // 非法成员拒绝
  expectThrow(() => data.createTask(p.id, { name: "坏任务", assignees: ["王五"] }), /成员/);

  // end < start 拒绝
  expectThrow(() => data.createTask(p.id, { name: "X", startDate: "2026-08-10", endDate: "2026-08-05" }), /结束|早于/);

  // 日期越界项目周期：软提示（不抛错，warnings 记录）
  const out = data.createTask(p.id, { name: "越界任务", startDate: "2026-07-01" });
  assert.ok(Array.isArray(out.warnings) && out.warnings.length > 0, "越界应产生警告");

  // 子任务
  const sub = data.createTask(p.id, { name: "子任务", parentTaskId: t1.id });
  assert.equal(sub.parent_task_id, t1.id, "子任务挂到父任务");

  // 孙任务
  const grand = data.createTask(p.id, { name: "孙任务", parentTaskId: sub.id });
  assert.equal(grand.parent_task_id, sub.id, "孙任务挂到子任务");

  // 父任务不存在拒绝
  expectThrow(() => data.createTask(p.id, { name: "X", parentTaskId: "nonexist" }), /父任务/);

  // 列表 + 父子关系（buildTaskTree 为内部函数，用原始 parent_task_id 断言）
  const tasks = data.listTasks(p.id);
  assert.ok(tasks.some((x) => x.id === t1.id));
  assert.equal(tasks.find((x) => x.id === sub.id)?.parent_task_id, t1.id, "子任务父级正确");
  assert.equal(tasks.find((x) => x.id === grand.id)?.parent_task_id, sub.id, "孙任务父级正确");

  // 更新任务（仅改名；完成任务前置「后代需已完成」由 r3r7 回归测试覆盖）
  const up = data.updateTask(p.id, t1.id, { name: "改名任务" });
  assert.equal(up.name, "改名任务");

  // 删除顶层任务 → 级联删除子/孙
  data.deleteTask(p.id, t1.id);
  const after = data.listTasks(p.id);
  assert.ok(!after.some((t) => t.id === t1.id || t.id === sub.id || t.id === grand.id), "级联删除子孙");
});

// ===== 3b. 任务优先级 =====
test("任务优先级：默认 P3 / update 可改 / 非法抛错", () => {
  const p = data.createProject({ name: "优先级项目" });

  // 默认 P3
  const t1 = data.createTask(p.id, { name: "默认任务" });
  assert.equal(t1.priority, "P3", "创建默认 P3");

  // 显式设置
  const t2 = data.createTask(p.id, { name: "紧急任务", priority: "P0" });
  assert.equal(t2.priority, "P0", "创建可指定 P0");

  // update 可改优先级
  const up = data.updateTask(p.id, t1.id, { priority: "P1" });
  assert.equal(up.priority, "P1", "update 可改优先级");
  const got = data.getTaskById(t1.id);
  assert.equal(got.priority, "P1", "改后读回正确");

  // 非法 priority 抛错（create / update 双路径）
  expectThrow(() => data.createTask(p.id, { name: "坏任务", priority: "P9" }), /P0~P5/);
  expectThrow(() => data.createTask(p.id, { name: "坏任务2", priority: "p2" }), /P0~P5/);
  expectThrow(() => data.updateTask(p.id, t1.id, { priority: "P8" }), /P0~P5/);

  // createTasks 批量透传
  const batch = data.createTasks(p.id, [{ name: "批A", priority: "P4" }, { name: "批B" }]);
  assert.equal(batch[0].priority, "P4");
  assert.equal(batch[1].priority, "P3", "批量默认 P3");
});

// ===== 3c. listTasks 排序 =====
test("listTasks 排序：等级 → 开始时间 → 创建时间", () => {
  const p = data.createProject({ name: "排序项目" });
  data.createTask(p.id, { name: "P0", priority: "P0" });
  data.createTask(p.id, { name: "P2晚", priority: "P2", startDate: "2026-08-10" });
  data.createTask(p.id, { name: "P2早", priority: "P2", startDate: "2026-08-02" });
  data.createTask(p.id, { name: "P2无日期", priority: "P2" });
  data.createTask(p.id, { name: "P1", priority: "P1" });
  data.createTask(p.id, { name: "P3先", priority: "P3" });
  data.createTask(p.id, { name: "P3后", priority: "P3" });

  const names = data.listTasks(p.id).map((t) => t.name);
  // 等级优先：P0 → P1 → P2 → P3
  assert.deepEqual(names.slice(0, 2), ["P0", "P1"], "P0/P1 等级在前");
  // 同等级按开始时间（有日期在前，按日期升序），无日期排最后
  assert.deepEqual(names.slice(2, 5), ["P2早", "P2晚", "P2无日期"], "同等级按开始时间，无日期垫底");
  // 同等级同无日期：按创建时间（先创建在前；稳定排序下即使同毫秒也保持插入序）
  assert.deepEqual(names.slice(5), ["P3先", "P3后"], "无日期同等级按创建时间");
});

// ===== 3d. 任务里程碑 =====
test("任务里程碑：默认 false / 显式设置 / update 切换 / 非法抛错", () => {
  const p = data.createProject({ name: "里程碑项目", planStart: "2026-08-01", planEnd: "2026-08-31" });

  // 默认 false
  const t1 = data.createTask(p.id, { name: "普通任务" });
  assert.equal(t1.isMilestone, false, "创建默认 isMilestone=false");

  // 显式 true
  const t2 = data.createTask(p.id, { name: "里程碑任务", isMilestone: true, startDate: "2026-08-10" });
  assert.equal(t2.isMilestone, true, "创建可指定 isMilestone=true");

  // 0/1 数字归一化
  const t3 = data.createTask(p.id, { name: "数字1任务", isMilestone: 1 });
  assert.equal(t3.isMilestone, true, "isMilestone=1 归一化为 true");
  const t4 = data.createTask(p.id, { name: "数字0任务", isMilestone: 0 });
  assert.equal(t4.isMilestone, false, "isMilestone=0 归一化为 false");

  // update 可切换
  const up = data.updateTask(p.id, t1.id, { isMilestone: true });
  assert.equal(up.isMilestone, true, "update 可设里程碑");
  const off = data.updateTask(p.id, t1.id, { isMilestone: false });
  assert.equal(off.isMilestone, false, "update 可取消里程碑");

  // 读回（getTaskById / listTasks / getProjectTasks 三条路径）
  const got = data.getTaskById(t2.id);
  assert.equal(got.isMilestone, true, "getTaskById 返回 isMilestone");
  const listed = data.listTasks(p.id).find((x) => x.id === t2.id);
  assert.equal(listed.isMilestone, true, "listTasks 返回 isMilestone");
  const proj = data.getProject(p.id);
  const treeHit = (list) => list.some((t) => t.id === t2.id ? t.isMilestone : (t.subtasks || []).some((s) => s.id === t2.id && s.isMilestone));
  assert.ok(treeHit(proj.tasks), "getProject 树形任务返回 isMilestone");

  // 非法值抛错（create / update 双路径）
  expectThrow(() => data.createTask(p.id, { name: "坏任务", isMilestone: "yes" }), /布尔/);
  expectThrow(() => data.updateTask(p.id, t1.id, { isMilestone: "true" }), /布尔/);

  // createTasks 批量透传
  const batch = data.createTasks(p.id, [{ name: "批里程碑", isMilestone: true }, { name: "批普通" }]);
  assert.equal(batch[0].isMilestone, true);
  assert.equal(batch[1].isMilestone, false, "批量默认 false");
});

// ===== 4. 批量创建 + 事务回滚 =====
test("createTasks：批量 + 中途失败整体回滚", () => {
  const p = data.createProject({ name: "批量项目", members: ["张三"] });

  const items = [
    { name: "任务A" },
    { name: "任务B", assignees: ["张三"] },
    { name: "任务C" },
  ];
  const created = data.createTasks(p.id, items);
  assert.equal(created.length, 3);

  // 超 50 拒绝
  const many = Array.from({ length: 51 }, (_, i) => ({ name: `任务${i}` }));
  expectThrow(() => data.createTasks(p.id, many), /50/);

  // 缺名拒绝
  expectThrow(() => data.createTasks(p.id, [{ name: "ok" }, { name: "" }]), /名称/);

  // 事务回滚：第 2 条非法成员 → 整体回滚（第 1 条也不应存在）
  const beforeCount = data.listTasks(p.id).length;
  expectThrow(() => data.createTasks(p.id, [{ name: "回滚A" }, { name: "回滚B", assignees: ["不存在"] }]), /成员/);
  const afterCount = data.listTasks(p.id).length;
  assert.equal(afterCount, beforeCount, "失败后无残留");
});

// ===== 5. 批注 =====
test("批注：单条/批量/更新确认/删除 + 跨项目校验", () => {
  const p = data.createProject({ name: "批注项目" });
  const t = data.createTask(p.id, { name: "批注任务" });

  const a1 = data.createAnnotation(p.id, t.id, { content: "<p>第一条</p>" });
  assert.ok(a1.id);

  const many = data.createAnnotations(p.id, t.id, [{ content: "批量1" }, { content: "批量2" }]);
  assert.equal(many.length, 2);

  // 跨项目校验
  const p2 = data.createProject({ name: "另一个项目" });
  expectThrow(() => data.createAnnotation(p2.id, t.id, { content: "跨项目" }), /不存在|属于/);

  // 更新 + 确认
  const up = data.updateAnnotation(t.id, a1.id, { content: "改后内容", confirmed: true });
  assert.equal(up.confirmed, true);

  // 空内容拒绝
  expectThrow(() => data.updateAnnotation(t.id, a1.id, { content: "   " }), /不能为空/);

  // 删除（签名：projectId, taskId, annId）
  data.deleteAnnotation(p.id, t.id, a1.id);
  const list = data.getTaskAnnotations(t.id);
  assert.ok(!list.some((a) => a.id === a1.id));
});

// ===== 6. sanitize =====
test("sanitize：XSS 剥离 / img data: 保留 / 事件属性剔除", () => {
  const p = data.createProject({ name: "清洗项目" });
  const t = data.createTask(p.id, { name: "清洗任务" });

  const ann = data.createAnnotation(p.id, t.id, {
    content: `<p onclick="alert(1)">安全文本<script>alert(2)</script></p><img src="data:image/png;base64,iVBORw0KGgo=">`,
  });
  assert.ok(!ann.content.includes("<script"), "script 应被剥离");
  assert.ok(!ann.content.includes("onclick"), "事件属性应被剥离");
  assert.ok(ann.content.includes('src="data:image/png;base64,'), "data:image 应保留");
  assert.ok(ann.content.includes("安全文本"), "文本应保留");
});

// ===== 7. 搜索 =====
test("listTasks keyword：命中任务名/描述/批注内容", () => {
  const p = data.createProject({ name: "搜索项目" });
  const t = data.createTask(p.id, { name: "登录模块", description: "<p>实现登录</p>" });
  data.createTask(p.id, { name: "注册模块" });
  data.createAnnotation(p.id, t.id, { content: "含有关键词：token 校验" });

  const hit1 = data.listTasks(p.id, { keyword: "登录" });
  assert.ok(hit1.some((x) => x.id === t.id), "任务名命中");

  const hit2 = data.listTasks(p.id, { keyword: "token" });
  assert.ok(hit2.some((x) => x.id === t.id), "批注内容命中");
});

// ===== 8. 日历任务 =====
test("listCalendarTasks：仅返回有起止日期的任务", () => {
  const p = data.createProject({ name: "日历项目" });
  data.createTask(p.id, { name: "有日期", startDate: "2026-08-05", endDate: "2026-08-10" });
  data.createTask(p.id, { name: "无日期" });

  const cal = data.listCalendarTasks("undone", p.id);
  assert.ok(cal.every((t) => t.startDate && t.endDate), "都应有日期");
  assert.ok(cal.some((t) => t.name === "有日期"));
  assert.ok(!cal.some((t) => t.name === "无日期"));
});

// ===== 8b. 日历任务：里程碑标记透传 =====
test("listCalendarTasks：isMilestone 透传", () => {
  const p = data.createProject({ name: "日历里程碑项目" });
  data.createTask(p.id, { name: "里程碑", startDate: "2026-08-05", endDate: "2026-08-10", isMilestone: true });
  const cal = data.listCalendarTasks("undone", p.id);
  assert.ok(cal.some((t) => t.name === "里程碑" && t.isMilestone === true), "日历任务应带 isMilestone");
});

// ===== 9. 项目统计 =====
test("项目统计：taskCount / incompleteTaskCount", () => {
  const p = data.createProject({ name: "统计项目" });
  data.createTask(p.id, { name: "未完成" });
  const done = data.createTask(p.id, { name: "已完成" });
  data.updateTask(p.id, done.id, { done: true });

  const proj = data.listProjects().find((x) => x.id === p.id);
  assert.equal(proj.taskCount, 2);
  assert.equal(proj.incompleteTaskCount, 1);
});

// ===== 10. 批注 kind =====
test("批注 kind：创建/筛选/老数据兜底/非法值拦截", () => {
  const p = data.createProject({ name: "kind项目" });
  const t = data.createTask(p.id, { name: "kind任务" });

  const n = data.createAnnotation(p.id, t.id, { content: "备注" });
  const d = data.createAnnotation(p.id, t.id, { content: "决策", kind: "decision" });
  const r = data.createAnnotation(p.id, t.id, { content: "风险", kind: "risk" });
  assert.equal(n.kind, "note");
  assert.equal(d.kind, "decision");
  assert.equal(r.kind, "risk");

  // 老数据：库内 NULL → 读取 note
  data.createAnnotation(p.id, t.id, { content: "x" });
  // 筛选（note = 显式 note 1 条 + 老数据兜底 1 条 = 2）
  assert.equal(data.getTaskAnnotations(t.id, "decision").length, 1);
  assert.equal(data.getTaskAnnotations(t.id, "note").length, 2);
  // 非法
  expectThrow(() => data.createAnnotation(p.id, t.id, { content: "x", kind: "bad" }), /kind/);
});

// ===== 11. 文件资产化 =====
test("文件资产化：登记读元信息 / digest / 路径失效防御", () => {
  const p = data.createProject({ name: "文件项目" });
  const real = path.join(tmpDir, "REPORT.PDF");
  fs.writeFileSync(real, Buffer.alloc(1200));
  const f = data.addFile(p.id, real, "摘要");
  assert.equal(f.size, 1200);
  assert.equal(f.ext, "pdf");
  assert.equal(f.digest, "摘要");
  assert.equal(f.indexed, 0);
  // 不存在路径
  const bad = data.addFile(p.id, path.join(tmpDir, "missing.pdf"));
  assert.equal(bad.size, null);
  // digest 超长截断
  const long = data.addFile(p.id, real, "a".repeat(600));
  assert.equal(long.digest.length, 500);
  // getProject 带新字段
  const proj = data.getProject(p.id);
  assert.ok(proj.files.every((x) => "size" in x && "ext" in x && "digest" in x));
});

// ===== 12. 会话关联 =====
test("会话关联：link 去重 / unlink / 脏数据兜底", () => {
  const p = data.createProject({ name: "会话项目" });
  data.linkProjectSession(p.id, "sess-1");
  data.linkProjectSession(p.id, "sess-1");
  data.linkProjectSession(p.id, "sess-2");
  assert.equal(data.listProjectSessions(p.id).length, 2);
  data.unlinkProjectSession(p.id, "sess-1");
  assert.equal(data.listProjectSessions(p.id).length, 1);
  // 非法 sessionId
  expectThrow(() => data.linkProjectSession(p.id, "a".repeat(129)), /128/);
  expectThrow(() => data.linkProjectSession(p.id, "bad 空格"), /sessionId/);
  // 项目不存在
  expectThrow(() => data.linkProjectSession("no", "s"), /不存在/);
});

// ===== 13. 总结持久化 + 风险识别 =====
test("总结：保存/查询/50KB 上限 + 风险规则触发", () => {
  const p = data.createProject({ name: "总结项目", status: "进行中", planStart: "2026-01-01", planEnd: "2026-12-31" });
  data.saveProjectSummary(p.id, '{"summary":"正常"}', "auto");
  data.saveProjectSummary(p.id, "{\"summary\":\"正常2\"}", "manual");
  assert.equal(data.getProjectSummaries(p.id).length, 2);
  assert.equal(data.getProjectSummaries(p.id, 1).length, 1);
  // 50KB 上限
  expectThrow(() => data.saveProjectSummary(p.id, JSON.stringify({ summary: "a".repeat(60000) })), /50KB/);
  // 风险：延期任务（endDate 在过去）
  const t = data.createTask(p.id, { name: "延期任务", endDate: "2026-01-01" });
  const s = data.summarizeProject(p.id);
  assert.ok(s.risks.some((r) => r.level === "high" && r.desc.includes("延期")), "应识别延期 high 风险");
  assert.ok(s.delayed.length >= 1, "delayed 应有延期任务");
  assert.ok(s.project.progress >= 0 && s.project.progress <= 100, "progress 在 0-100");
  assert.ok(s.nextSteps.length > 0, "nextSteps 非空");
  // 空项目
  const empty = data.createProject({ name: "空总结项目" });
  const se = data.summarizeProject(empty.id);
  assert.equal(se.project.progress, 0);
  assert.equal(se.completed.length, 0);
  // 已取消：nextSteps 提示可重启，风险仍保留（规则不受影响）
  const cancelled = data.createProject({ name: "已取消项目", status: "已取消" });
  data.createTask(cancelled.id, { name: "取消任务", endDate: "2026-01-01" });
  const sc = data.summarizeProject(cancelled.id);
  assert.ok(sc.nextSteps.some((n) => n.includes("重启")), "已取消项目应提示可重启");
  assert.equal(sc.nextSteps.length, 1, "已取消项目只输出一条重启提示");
  assert.ok(sc.project.status === "已取消", "已取消状态应透传");
  // 已归档：nextSteps 为空（前端走撒花缺省态），project.archived 标记透传
  const archived = data.createProject({ name: "归档项目", status: "已完成" });
  data.updateProject(archived.id, { archived: true });
  const sa = data.summarizeProject(archived.id);
  assert.equal(sa.nextSteps.length, 0, "已归档项目 nextSteps 应为空");
  assert.equal(sa.project.archived, true, "archived 标记应透传");
});
test("askProject：scope 齐全 / decisions 过滤 / all 四段", () => {
  const p = data.createProject({ name: "ask项目" });
  const t = data.createTask(p.id, { name: "任务" });
  data.createAnnotation(p.id, t.id, { content: "决策A", kind: "decision" });
  data.createAnnotation(p.id, t.id, { content: "备注B", kind: "note" });
  data.createNote(p.id, { content: "备注1" });
  data.saveProjectSummary(p.id, "{\"summary\":\"进展\"}", "auto");

  const d = data.askProject(p.id, "decisions");
  assert.equal(d.decisions.length, 1);
  assert.equal(d.decisions[0].content, "决策A");
  const a = data.askProject(p.id, "all");
  assert.ok(a.summary && a.decisions && a.timeline && a.files, "all 四段齐全");
  assert.equal(a.risks, undefined, "all 不应含顶层 risks");
  expectThrow(() => data.askProject(p.id, "bad"), /scope/);
});

// ===== 15. 成员管理 =====
test("成员：创建 / 重名拒绝 / 改名 / 删除", () => {
  const m = data.createMember("MEM-甲");
  assert.ok(m.id, "应返回 id");
  assert.equal(m.name, "MEM-甲");

  // trim + 空名校验
  const mTrim = data.createMember("  MEM-乙  ");
  assert.equal(mTrim.name, "MEM-乙", "应 trim 后入库");
  expectThrow(() => data.createMember("   "), /不能为空/);

  // 重名拒绝（含 trim 后重名）
  expectThrow(() => data.createMember("MEM-甲"), /成员.*已存在/);
  expectThrow(() => data.createMember(" MEM-乙 "), /成员.*已存在/);

  // listMembers 按 name 排序
  const names = data.listMembers().map((x) => x.name);
  assert.ok(names.includes("MEM-甲") && names.includes("MEM-乙"), "list 应包含新建成员");
  assert.deepEqual(names, [...names].sort(), "list 应按 name 排序");

  // 改名 + 改后重名拒绝（排除自身）
  const renamed = data.renameMember(m.id, "MEM-甲改");
  assert.equal(renamed.name, "MEM-甲改");
  // 改回同名：不视为重名，正常返回
  const same = data.renameMember(m.id, "MEM-甲改");
  assert.equal(same.name, "MEM-甲改", "改成同名应成功");
  expectThrow(() => data.renameMember(mTrim.id, "MEM-甲改"), /成员.*已存在/, "改名撞他人应拒绝");
  expectThrow(() => data.renameMember(m.id, "  "), /不能为空/);
  expectThrow(() => data.renameMember("no-such", "任意名"), /不存在/);

  // 删除 + 删不存在
  assert.equal(data.deleteMember(m.id), true);
  expectThrow(() => data.deleteMember(m.id), /不存在/);
  assert.ok(!data.listMembers().some((x) => x.id === m.id), "删除后不应再列出");
});

test("成员：allKnownNames 聚合（含历史项目里的成员名、去重）", () => {
  // 历史人名：只出现在项目/任务里，未录入全局 members 表
  const p = data.createProject({ name: "MEM-聚合项目", members: ["MEM-历史人甲", "MEM-历史人乙"] });
  data.createTask(p.id, { name: "MEM-聚合任务", assignees: ["MEM-历史人甲"] });
  // 全局成员
  data.createMember("MEM-全局人");

  const known = data.allKnownNames();
  assert.ok(Array.isArray(known) && known.length > 0, "应聚合出名字");
  // members 表 ∪ projects.members ∪ tasks.assignees
  assert.ok(known.includes("MEM-全局人"), "应含全局成员");
  assert.ok(known.includes("MEM-历史人甲"), "应含项目成员（历史）");
  assert.ok(known.includes("MEM-历史人乙"), "应含项目成员（历史）");
  // 去重：同名只出现一次
  assert.equal(known.filter((n) => n === "MEM-历史人甲").length, 1, "同名应去重");
  // 排序
  assert.deepEqual(known, [...known].sort((a, b) => a.localeCompare(b, "zh")), "应按名称排序");
});

// ===== 16. 审计日志（审计追踪） =====
test("审计：写操作产生记录 / old-new 正确 / 读不产生 / 项目隔离 / 分页 / 级联删除", () => {
  const p = data.createProject({ name: "审计项目", members: ["审计人甲"], status: "待开始" });
  const p2 = data.createProject({ name: "审计项目2" });
  const pid = p.id;

  // —— 创建项目 ——
  let logs = data.listAuditLogs(pid);
  assert.equal(logs.items.length, 1, "建项目应产生 1 条审计");
  assert.equal(logs.items[0].action, "创建项目");
  assert.equal(logs.items[0].targetType, "project");
  assert.equal(logs.items[0].targetId, pid);
  assert.equal(logs.items[0].oldValue, null, "创建无旧值");
  const createdNew = JSON.parse(logs.items[0].newValue);
  assert.equal(createdNew.name, "审计项目");
  assert.equal(createdNew.status, "待开始");
  assert.deepEqual(createdNew.members, ["审计人甲"]);

  // —— 改状态：old/new 正确 ——
  data.updateProject(pid, { status: "进行中" });
  logs = data.listAuditLogs(pid);
  // 注：多条操作可能同毫秒（created_at 相同），断言按动作+内容匹配，不依赖 items[0] 顺序
  const statusLog = logs.items.find((x) => x.action === "更新项目" && JSON.parse(x.oldValue).status === "待开始");
  assert.ok(statusLog, "改状态应产生更新项目记录");
  assert.equal(JSON.parse(statusLog.newValue).status, "进行中");

  // —— 改成员 ——
  data.updateProject(pid, { members: ["审计人甲", "审计人乙"] });
  logs = data.listAuditLogs(pid);
  const memberLog = logs.items.find((x) => x.action === "更新项目" && Array.isArray(JSON.parse(x.oldValue).members));
  assert.ok(memberLog, "改成员应产生更新项目记录");
  assert.deepEqual(JSON.parse(memberLog.oldValue).members, ["审计人甲"]);
  assert.deepEqual(JSON.parse(memberLog.newValue).members, ["审计人甲", "审计人乙"]);

  // —— 归档 / 恢复归档：动作特判 ——
  data.updateProject(pid, { archived: true });
  logs = data.listAuditLogs(pid);
  const archLog = logs.items.find((x) => x.action === "归档项目");
  assert.ok(archLog, "归档应产生归档项目记录");
  assert.equal(JSON.parse(archLog.oldValue).archived, false);
  assert.equal(JSON.parse(archLog.newValue).archived, true);
  data.updateProject(pid, { archived: false });
  logs = data.listAuditLogs(pid);
  assert.ok(logs.items.find((x) => x.action === "恢复归档"), "取消归档应产生恢复归档记录");

  // —— 任务：创建 / 更新（含 done 归一 bool）——
  const t = data.createTask(pid, { name: "审计任务", assignees: ["审计人甲"] });
 // 批注需在任务未完成时挂载（规则：已完成任务不允许挂载便利贴）
  const a = data.createAnnotation(pid, t.id, { content: "审计批注A", kind: "note" });
 //  规则：完成任务前便利贴必须全部确认（顺带验证 kind+confirmed 变更审计）
  data.updateAnnotation(t.id, a.id, { kind: "risk", confirmed: true });
  data.updateTask(pid, t.id, { name: "审计任务改", done: true });
  logs = data.listAuditLogs(pid);
  const taskLog = logs.items.find((x) => x.action === "更新任务" && x.targetId === t.id);
  assert.ok(taskLog, "更新任务应产生记录");
  const taskOld = JSON.parse(taskLog.oldValue);
  const taskNew = JSON.parse(taskLog.newValue);
  assert.equal(taskOld.name, "审计任务");
  assert.equal(taskOld.done, false, "done 旧值应为 bool false");
  assert.equal(taskNew.done, true, "done 新值应为 bool true");

  // —— 批注：删除（kind/confirmed 变更已在上方验证）——
  data.deleteAnnotation(pid, t.id, a.id);
  logs = data.listAuditLogs(pid);
  const delAnnLog = logs.items.find((x) => x.action === "删除批注" && x.targetId === a.id);
  assert.ok(delAnnLog, "删除批注应产生记录");
  assert.ok(JSON.parse(delAnnLog.oldValue).content.includes("审计批注A"), "删除应留旧值");
  assert.equal(delAnnLog.newValue, null);

  // —— 读操作不产生记录 ——
  const beforeRead = data.listAuditLogs(pid).total;
  data.getProject(pid);
  data.listProjects();
  data.listTasks(pid);
  data.getTaskById(t.id);
  data.getTaskAnnotations(t.id);
  assert.equal(data.listAuditLogs(pid).total, beforeRead, "读操作不应产生审计");

  // —— 项目隔离：p2 只有自己的创建记录 ——
  const logs2 = data.listAuditLogs(p2.id);
  assert.equal(logs2.total, 1, "p2 应只有 1 条（创建项目）");
  assert.equal(logs2.items[0].targetId, p2.id, "不应看到其他项目的记录");

  // —— 分页：limit / offset / total ——
  const all = data.listAuditLogs(pid, { limit: 200 });
  assert.ok(all.total > 3, `应有多条审计（实际 ${all.total}）`);
  assert.equal(all.items.length, all.total, "limit 200 应取全");
  const page1 = data.listAuditLogs(pid, { limit: 2 });
  assert.equal(page1.items.length, 2);
  assert.equal(page1.total, all.total, "total 不受 limit 影响");
  const page2 = data.listAuditLogs(pid, { limit: 2, offset: 2 });
  assert.equal(page2.items[0].id, all.items[2].id, "offset 分页应与全量顺序一致");
  // limit 上限 200
  assert.equal(data.listAuditLogs(pid, { limit: 999 }).items.length, all.total, "limit 超 200 应封顶");

  // —— 筛选：action 精确 / keyword 模糊 ——
  assert.equal(data.listAuditLogs(pid, { action: "删除批注" }).total, 1);
  assert.ok(data.listAuditLogs(pid, { keyword: "审计任务改" }).total >= 1, "keyword 应命中任务名");
  assert.ok(data.listAuditLogs(pid, { keyword: "审计批注A" }).total >= 1, "keyword 应命中 old_value");

  // —— 全局操作（成员/字典）不污染任何项目 ——
  data.createMember("审计全局成员");
  data.createDictCategory({ name: "审计全局字典" });
  assert.equal(data.listAuditLogs(pid).total, all.total, "全局操作不应出现在项目审计中");

  // —— 删除项目：审计级联删除（直查表验证无孤儿）——
  data.deleteTask(pid, t.id); // 先删任务（含已完成任务阻止删除项目的业务规则）
  data.deleteProject(p2.id);
  const orphan = data._db.prepare("SELECT COUNT(*) as c FROM audit_logs WHERE project_id = ?").get(p2.id).c;
  assert.equal(orphan, 0, "删除项目后审计应级联删除");
  expectThrow(() => data.listAuditLogs(p2.id), /不存在/);
});

// ===== 17. 便利贴与任务完成互斥规则 =====
test("便利贴规则：已完成任务禁挂载 / 禁修改冻结 / 完成前置需全部确认", () => {
  const p = data.createProject({ name: "规则项目" });
  const t = data.createTask(p.id, { name: "规则任务" });

  // 未完成任务：可挂载、可修改
  const a = data.createAnnotation(p.id, t.id, { content: "初始" });
  data.updateAnnotation(t.id, a.id, { content: "改后" });

  // 完成前置：有未确认便利贴时拒绝
  expectThrow(() => data.updateTask(p.id, t.id, { done: true }), /便利贴未确认/);

  // 确认后完成
  data.updateAnnotation(t.id, a.id, { confirmed: true });
  data.updateTask(p.id, t.id, { done: true });

  // 已完成任务：挂载被拒
  expectThrow(() => data.createAnnotation(p.id, t.id, { content: "新挂" }), /任务已完成/);
  expectThrow(() => data.createAnnotations(p.id, t.id, [{ content: "批量" }]), /任务已完成/);

  // 已完成任务：修改冻结（内容 / kind / confirmed 均拒绝）
  expectThrow(() => data.updateAnnotation(t.id, a.id, { content: "再改" }), /已冻结/);
  expectThrow(() => data.updateAnnotation(t.id, a.id, { kind: "risk" }), /已冻结/);
  expectThrow(() => data.updateAnnotation(t.id, a.id, { confirmed: false }), /已冻结/);

  // 已完成任务：删除不受限（下面在未完成任务上验证删除正常）
  const t2 = data.createTask(p.id, { name: "规则任务2" });
  const b = data.createAnnotation(p.id, t2.id, { content: "待删" });
  data.deleteAnnotation(p.id, t2.id, b.id);

  // 取消完成后再挂载：允许（流程放行，重新完成时仍要求全部确认）
  data.updateTask(p.id, t.id, { done: false });
  const c = data.createAnnotation(p.id, t.id, { content: "重新挂载" });
  data.updateAnnotation(t.id, c.id, { confirmed: true });
  data.updateTask(p.id, t.id, { done: true });
  const after = data.getTaskById(t.id);
  assert.equal(after.done, true, "重新完成应成功");
});

// ===== N. 方案管理（plans + plan_comments + 转任务）=====
test("方案：CRUD + 状态校验 + 评论 + 转任务 + 审计联动", () => {
  const proj = data.createProject({ name: "方案测试项目" });

  // 创建（默认草稿）
  const p1 = data.createPlan(proj.id, "A 方案：技术选型", "<p>富文本内容</p>");
  assert.equal(p1.status, "草稿");
  assert.ok(p1.id, "应返回 id");
  expectThrow(() => data.createPlan(proj.id, "  "), /不能为空/);
  expectThrow(() => data.createPlan(proj.id, "超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题超长标题"), /100/);

  // 列表（含评论数 / 分页 / 标题搜索）
  const list = data.listPlans(proj.id);
  assert.equal(list.total, 1);
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0].commentCount, 0);
  // 搜索命中 / 未命中
  assert.equal(data.listPlans(proj.id, { keyword: "技术选型" }).total, 1);
  assert.equal(data.listPlans(proj.id, { keyword: "不存在的标题" }).total, 0);
  // 分页：offset 越界返回空 items
  const paged = data.listPlans(proj.id, { limit: 10, offset: 10 });
  assert.equal(paged.total, 1);
  assert.equal(paged.items.length, 0);

  // 更新标题 + 状态（4 态：草稿/进行中/已采纳/已废弃）
  const updated = data.updatePlan(proj.id, p1.id, { status: "进行中", title: "A 方案：技术选型 v2" });
  assert.equal(updated.status, "进行中");
  assert.equal(updated.title, "A 方案：技术选型 v2");
  expectThrow(() => data.updatePlan(proj.id, p1.id, { status: "非法状态" }), /非法/);
  data.updatePlan(proj.id, p1.id, { status: "已废弃" });
  assert.equal(data.getPlan(proj.id, p1.id).status, "已废弃");

  // 评论（任何状态可评）
  const c1 = data.addPlanComment(proj.id, p1.id, "建议优先验证兼容性");
  assert.ok(c1.id, "评论应返回 id");
  expectThrow(() => data.addPlanComment(proj.id, p1.id, "  "), /不能为空/);
  const detail = data.getPlan(proj.id, p1.id);
  assert.equal(detail.comments.length, 1);
  assert.equal(detail.comments[0].content, "建议优先验证兼容性");

  // 一键转任务：仅已采纳可转；标题→任务名、内容→描述；不重复转
  expectThrow(() => data.convertPlanToTask(proj.id, p1.id), /已采纳/); // 已废弃状态不能转
  data.updatePlan(proj.id, p1.id, { status: "已采纳" });
  const conv = data.convertPlanToTask(proj.id, p1.id);
  assert.ok(conv.taskId, "应返回任务 id");
  expectThrow(() => data.convertPlanToTask(proj.id, p1.id), /已转为任务/);
  const after = data.getPlan(proj.id, p1.id);
  assert.equal(after.taskId, conv.taskId);
  assert.equal(after.taskExists, true);
  assert.ok(after.taskName, "应带任务名");
  const task = data.getTaskById(conv.taskId);
  assert.equal(task.name, "A 方案：技术选型 v2");
  assert.ok(task.description.includes("富文本内容"), "任务描述应含方案内容");

  // 状态业务校验（已采纳 + 已转任务 + 任务存在）：标题不可改、状态冻结、不可删
  expectThrow(() => data.updatePlan(proj.id, p1.id, { title: "改标题" }), /草稿/);
  expectThrow(() => data.updatePlan(proj.id, p1.id, { status: "草稿" }), /冻结/);
  expectThrow(() => data.deletePlan(proj.id, p1.id), /草稿/);

  // 删评论
  data.deletePlanComment(proj.id, p1.id, c1.id);
  assert.equal(data.getPlan(proj.id, p1.id).comments.length, 0);
  expectThrow(() => data.deletePlanComment(proj.id, p1.id, c1.id), /不存在/);

  // 任务删除后：状态冻结解除，可回退流转；回退到草稿后可删（级联删评论）
  data.deleteTask(proj.id, conv.taskId);
 // 删任务时同步清空 plans.task_id，方案回到「未转」状态（可再次转任务）
  const afterDel = data.getPlan(proj.id, p1.id);
  assert.equal(afterDel.taskId, null);
  assert.equal(afterDel.taskExists, null);
  data.updatePlan(proj.id, p1.id, { status: "草稿" }); // 悬空回退允许
  assert.equal(data.getPlan(proj.id, p1.id).status, "草稿");
  data.deletePlan(proj.id, p1.id);
  expectThrow(() => data.getPlan(proj.id, p1.id), /不存在/);

 // 审计联动：方案 CRUD/转任务留痕；统一评论表后，评论动作记为「添加评论」「删除评论」（targetType=comment）
  const audit = data.listAuditLogs(proj.id, {});
  const actions = audit.items.map((a) => a.action);
  for (const act of ["创建方案", "更新方案", "添加评论", "方案转任务", "删除评论", "删除方案"]) {
    assert.ok(actions.includes(act), `审计应包含 ${act}`);
  }
  assert.ok(audit.items.some((a) => a.action === "添加评论" && a.targetType === "comment"), "评论审计应指向 comment 对象");
});


// ===== 16. 项目级风险规则配置 =====
test("风险配置：默认合并 / 白名单校验 / summarize 按配置生效 / 审计", () => {
  const pj = data.createProject({ name: "风险配置项目" });
  const t = data.createTask(pj.id, { name: "任务A", endDate: "2020-01-01" }); // 长期延期
  // 今天 + 5 天（默认 3 天窗口不命中，配 7 天后命中）
  const nearDate = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    return d.toISOString().slice(0, 10);
  })();
  const t2 = data.createTask(pj.id, { name: "任务B", endDate: nearDate });

  // 未配置时 = 默认值，延期规则默认触发（high）
  const d1 = data.getRiskConfig(pj.id);
  assert.equal(d1.rules.delayed.days, 0, "默认延期阈值 0 天");
  assert.equal(d1.rules.nearDeadline.days, 3, "默认逼近窗口 3 天");
  assert.equal(d1.rules.annotationBacklog.minCount, 3, "默认积压阈值 3");
  const s1 = data.summarizeProject(pj.id);
  assert.ok(s1.risks.some((r) => r.desc.includes("已延期")), "默认应触发延期风险");

  // 关闭延期规则 + 改等级：延期不再出现，逼近截止等级自定义
  const cfg = data.updateRiskConfig(pj.id, {
    delayed: { enabled: false, days: 5, level: "low" },
    nearDeadline: { enabled: true, days: 7, level: "low" },
  });
  assert.equal(cfg.rules.delayed.enabled, false, "应保存关闭态");
  assert.equal(cfg.rules.delayed.days, 5, "应保存自定义阈值");
  assert.equal(cfg.rules.nearDeadline.days, 7, "应保存逼近窗口");
  const s2 = data.summarizeProject(pj.id);
  assert.ok(!s2.risks.some((r) => r.desc.includes("已延期")), "关闭后不应再报延期");
  const near = s2.risks.find((r) => r.desc.includes("天内到期"));
  assert.ok(near, "7 天窗口应命中逼近截止");
  assert.equal(near.level, "low", "逼近截止等级应可配");

  // 非法字段/类型兜底为默认
  const cfg2 = data.updateRiskConfig(pj.id, { delayed: { days: -3, level: "urgent" } });
  assert.equal(cfg2.rules.delayed.days, 0, "负数阈值应回退默认");
  assert.equal(cfg2.rules.delayed.level, "high", "非法等级应回退默认");

  // 审计留痕
  const audit = data.listAuditLogs(pj.id, {});
  assert.ok(audit.items.some((a) => a.action === "更新风险配置"), "应留审计");
});

test("需求管理：CRUD + 三态流转 + 方案双向挂载 + 冻结校验 + 审计", () => {
  const pj = data.createProject({ name: "需求测试" });
  const planA = data.createPlan(pj.id, "方案A");
  const planB = data.createPlan(pj.id, "方案B");

  // 创建（带关联）
  const r1 = data.createRequirement(pj.id, { name: "需求一", description: "<p>d</p>", priority: "P1", planIds: [planA.id, planB.id] });
  assert.equal(r1.status, "待处理");
  assert.equal(r1.priority, "P1");
  assert.equal(r1.plans.length, 2);
  assert.deepEqual(r1.planIds.sort(), [planA.id, planB.id].sort());

  // 列表：总数 + planCount + planIds
  const list = data.listRequirements(pj.id, {});
  assert.equal(list.total, 1);
  assert.equal(list.items[0].planCount, 2);
  assert.deepEqual(list.items[0].planIds.sort(), [planA.id, planB.id].sort());

  // 筛选：keyword / status
  assert.equal(data.listRequirements(pj.id, { keyword: "需求一" }).total, 1);
  assert.equal(data.listRequirements(pj.id, { keyword: "不存在" }).total, 0);
  assert.equal(data.listRequirements(pj.id, { status: "已完成" }).total, 0);

  // 编辑（待处理可改）
  const r2 = data.updateRequirement(pj.id, r1.id, { name: "需求一改", planIds: [planA.id] });
  assert.equal(r2.name, "需求一改");
  assert.equal(r2.plans.length, 1);

  // 状态流转：待处理 → 已完成
  const r3 = data.updateRequirementStatus(pj.id, r1.id, "已完成");
  assert.equal(r3.status, "已完成");

 // 已完成冻结：不可编辑（状态流转已放开，仅编辑仍限待处理）
  assert.throws(() => data.updateRequirement(pj.id, r1.id, { name: "x" }), /不可修改/);
 // 状态自由流转：已完成 → 已取消（放开状态机）
  assert.equal(data.updateRequirementStatus(pj.id, r1.id, "已取消").status, "已取消");
  // 已取消 → 待处理（切回）
  assert.equal(data.updateRequirementStatus(pj.id, r1.id, "待处理").status, "待处理");

  // 关联/解除
  data.linkRequirementPlans(pj.id, r1.id, [planB.id]);
  assert.equal(data.getRequirement(pj.id, r1.id).plans.length, 2);
  data.unlinkRequirementPlans(pj.id, r1.id, [planB.id]);
  assert.equal(data.getRequirement(pj.id, r1.id).plans.length, 1);

  // 方案反向展示
  const pA = data.getPlan(pj.id, planA.id);
  assert.equal(pA.requirements.length, 1);
  assert.equal(pA.requirements[0].name, "需求一改");

  // 无效状态
  assert.throws(() => data.updateRequirementStatus(pj.id, r1.id, "进行中"), /无效需求状态/);

 // 已完成不可删除（交付记录保留）
  const rDone = data.createRequirement(pj.id, { name: "完成不可删", description: "", priority: "P3", planIds: [] });
  data.updateRequirementStatus(pj.id, rDone.id, "已完成");
  assert.throws(() => data.deleteRequirement(pj.id, rDone.id), /已完成的需求不可删除/);
  assert.equal(data.getRequirement(pj.id, rDone.id).status, "已完成", "禁删后仍存在");
  // 已取消可删（清理废弃数据）
  data.updateRequirementStatus(pj.id, rDone.id, "已取消");
  data.deleteRequirement(pj.id, rDone.id);
  assert.throws(() => data.getRequirement(pj.id, rDone.id), /不存在/);

 // 方案侧反向挂载：updatePlan 关联需求 + 双向一致 + 仅改关联也生效
  data.updatePlan(pj.id, planA.id, { requirementIds: [r1.id] });
  assert.equal(data.getPlan(pj.id, planA.id).requirements.length, 1, "方案应挂 1 个需求");
  assert.ok(data.getRequirement(pj.id, r1.id).planIds.includes(planA.id), "需求侧应反向可见");
  data.updatePlan(pj.id, planA.id, { requirementIds: [] });
  assert.equal(data.getPlan(pj.id, planA.id).requirements.length, 0, "清空关联生效");
  assert.equal(data.getRequirement(pj.id, r1.id).planIds.includes(planA.id), false, "需求侧同步清空");

  // 删除 + 级联清关联 + 审计
  data.deleteRequirement(pj.id, r1.id);
  assert.equal(data.listRequirements(pj.id, {}).total, 0);
  assert.throws(() => data.getRequirement(pj.id, r1.id), /不存在/);
  const audit = data.listAuditLogs(pj.id, {});
  const actions = new Set(audit.items.map((a) => a.action));
  ["创建需求", "更新需求", "更新需求状态", "关联方案", "解除方案关联", "删除需求"].forEach((a) => assert.ok(actions.has(a), `应有审计动作 ${a}`));
});

// ===== 19. 文件夹（文件系统重构） =====
test("文件夹：创建/同级重名拒绝/不同父级可同名/树结构/更新", () => {
  const p = data.createProject({ name: "文件夹项目" });
  // 根级创建
  const a = data.createFolder(p.id, { name: "设计稿" });
  assert.ok(a.id, "应返回 id");
  assert.equal(a.parentId, null);
  // 同级重名拒绝
  expectThrow(() => data.createFolder(p.id, { name: "设计稿" }), /已存在/);
  // 名称校验
  expectThrow(() => data.createFolder(p.id, { name: "  " }), /不能为空/);
  expectThrow(() => data.createFolder(p.id, { name: "x".repeat(51) }), /50/);
  // 嵌套
  const b = data.createFolder(p.id, { name: "V2", parentId: a.id });
  const c = data.createFolder(p.id, { name: "folder-a", parentId: b.id });
  assert.equal(b.parentId, a.id);
  assert.equal(c.parentId, b.id);
  // 不同父级可同名（根下再建 V2 不冲突）
  const d = data.createFolder(p.id, { name: "V2" });
  assert.ok(d.id);
  // 父级不存在 / 不属于该项目
  expectThrow(() => data.createFolder(p.id, { name: "x", parentId: "nope" }), /不存在/);
  const other = data.createProject({ name: "别的项目" });
  expectThrow(() => data.createFolder(other.id, { name: "x", parentId: a.id }), /不存在/);
  // 树结构
  const tree = data.listFolders(p.id);
  assert.equal(tree.length, 2);
  const rootA = tree.find((n) => n.id === a.id);
  assert.ok(rootA, "设计稿应在根层");
  assert.equal(rootA.children.length, 1);
  assert.equal(rootA.children[0].id, b.id);
  assert.equal(rootA.children[0].children[0].id, c.id);
  // getFolder 单查
  assert.equal(data.getFolder(p.id, b.id).name, "V2");
  assert.equal(data.getFolder(p.id, "nope"), null);
  // 更新：改名
  const renamed = data.updateFolder(p.id, a.id, { name: "设计v2" });
  assert.equal(renamed.name, "设计v2");
  // 同名不改不拦（幂等）
  const same = data.updateFolder(p.id, d.id, { name: "V2" });
  assert.equal(same.name, "V2");
  // 同级重名拒绝（根下已有「设计v2」）
  expectThrow(() => data.updateFolder(p.id, d.id, { name: "设计v2" }), /已存在/);
  // 名称空校验
  expectThrow(() => data.updateFolder(p.id, d.id, { name: "" }), /不能为空/);
  // 不属于该项目
  expectThrow(() => data.updateFolder(other.id, a.id, { name: "x" }), /不存在/);
});

test("文件夹：换父级防环（自身/子孙）+ 正常移动", () => {
  const p = data.createProject({ name: "防环项目" });
  const a = data.createFolder(p.id, { name: "A" });
  const b = data.createFolder(p.id, { name: "B", parentId: a.id });
  const c = data.createFolder(p.id, { name: "C", parentId: b.id });
  // 自身
  expectThrow(() => data.updateFolder(p.id, a.id, { parentId: a.id }), /自身/);
  // 子孙（C 是 A 的孙）
  expectThrow(() => data.updateFolder(p.id, a.id, { parentId: c.id }), /子文件夹/);
  // 不存在父级
  expectThrow(() => data.updateFolder(p.id, a.id, { parentId: "nope" }), /不存在/);
  // 正常移动：C 移到根
  const moved = data.updateFolder(p.id, c.id, { parentId: "" });
  assert.equal(moved.parentId, null);
  // 移回 B 下
  assert.equal(data.updateFolder(p.id, c.id, { parentId: b.id }).parentId, b.id);
  // 改名 + 换父同时发生：重名按新父级校验（根下无 C，可移）
  const b2 = data.createFolder(p.id, { name: "B2" });
  const moved2 = data.updateFolder(p.id, b2.id, { name: "C", parentId: null });
  assert.equal(moved2.name, "C");
  assert.equal(moved2.parentId, null);
});

test("文件夹：删除真删除语义（递归删子孙夹 + 其下文件登记，磁盘文件不动）", () => {
  const p = data.createProject({ name: "真删除项目" });
  const real = path.join(tmpDir, "folder-test.txt");
  fs.writeFileSync(real, "hello");
  // 结构：A/B/C 三层
  const a = data.createFolder(p.id, { name: "A" });
  const b = data.createFolder(p.id, { name: "B", parentId: a.id });
  const c = data.createFolder(p.id, { name: "C", parentId: b.id });
  // 文件分布：根 1 个、A 下 1 个、B 下 1 个、C 下 1 个
  const fRoot = data.addFile(p.id, real);
  const fA = data.addFile(p.id, real, undefined, a.id);
  const fB = data.addFile(p.id, real, undefined, b.id);
  const fC = data.addFile(p.id, real, undefined, c.id);
  assert.equal(fA.folderId, a.id);

  // 删除 C：仅 C 自身 + C 下 1 文件被删，B/A/根文件不动
  const r1 = data.deleteFolder(p.id, c.id);
  assert.equal(r1.deletedFolders, 1, "C 自身 1 个文件夹");
  assert.equal(r1.deletedFiles, 1, "C 下 1 个文件登记");
  assert.equal(data.getFolder(p.id, c.id), null);
  assert.equal(data.getFile(p.id, fC.id), null, "C 下文件登记已删");
  assert.equal(data.getFile(p.id, fB.id).folderId, b.id, "B 下文件不动");

  // 删除 A：递归删 A+B 两个夹 + A/B 下 2 个文件；根文件保留
  const r2 = data.deleteFolder(p.id, a.id);
  assert.equal(r2.deletedFolders, 2, "A + B 共 2 个文件夹");
  assert.equal(r2.deletedFiles, 2, "A/B 下共 2 个文件登记");
  assert.equal(data.getFolder(p.id, a.id), null);
  assert.equal(data.getFolder(p.id, b.id), null);
  assert.equal(data.getFile(p.id, fA.id), null);
  assert.equal(data.getFile(p.id, fB.id), null);
  assert.equal(data.getFile(p.id, fRoot.id).folderId, null, "根目录文件不动");
  assert.equal(data.listFolders(p.id).length, 0, "树已清空");
  assert.equal(data.listFiles(p.id).length, 1, "仅剩根目录文件");
  // 删除不存在的文件夹
  expectThrow(() => data.deleteFolder(p.id, "nope"), /不存在/);
});

test("文件夹：listFiles 过滤（folderId/名称搜索）+ moveFile + getProject 联动", () => {
  const p = data.createProject({ name: "过滤项目" });
  const real = path.join(tmpDir, "filter.txt");
  fs.writeFileSync(real, "hi");
  const a = data.createFolder(p.id, { name: "夹A" });
  const f1 = data.addFile(p.id, real);                     // 根
  const f2 = data.addFile(p.id, real, undefined, a.id);    // 夹A
  const f3 = data.addFile(p.id, real, undefined, a.id);    // 夹A
  // folderId 过滤：全部 / 根 / 指定夹
  assert.equal(data.listFiles(p.id).length, 3);
  assert.deepEqual(data.listFiles(p.id, { folderId: null }).map((f) => f.id), [f1.id]);
  assert.deepEqual(data.listFiles(p.id, { folderId: a.id }).map((f) => f.id).sort(), [f2.id, f3.id].sort());
  // 名称搜索（不区分大小写 + 通配符转义）
  assert.equal(data.listFiles(p.id, { name: "FILTER" }).length, 3);
  assert.equal(data.listFiles(p.id, { name: "夹" }).length, 0);
  assert.equal(data.listFiles(p.id, { name: "%" }).length, 0, "通配符应转义为字面量");
  // moveFile：移入夹 / 移回根 / 不存在目标 / 无变化幂等
  assert.equal(data.moveFile(p.id, f1.id, a.id).folderId, a.id);
  assert.equal(data.moveFile(p.id, f1.id, null).folderId, null);
  expectThrow(() => data.moveFile(p.id, f1.id, "nope"), /不存在/);
  expectThrow(() => data.moveFile(p.id, "nope", a.id), /不存在/);
  assert.equal(data.moveFile(p.id, f1.id, a.id).folderId, a.id);
  // 跨项目隔离：其他项目的文件夹不能过滤本项目文件
  const other = data.createProject({ name: "隔离项目" });
  const fOther = data.addFile(other.id, real);
  assert.equal(data.listFiles(other.id, { folderId: a.id }).length, 0, "其他项目的文件夹不能过滤本项目文件");
  assert.equal(data.listFiles(other.id).map((f) => f.id)[0], fOther.id);
  // getProject 联动：files 带 folderId/pathExists，folders 为树
  const proj = data.getProject(p.id);
  const fa = proj.files.find((f) => f.id === f2.id);
  assert.equal(fa.folderId, a.id);
  assert.equal(fa.pathExists, true);
  const missing = data.addFile(p.id, path.join(tmpDir, "not-exist.txt"));
  assert.equal(data.getFile(p.id, missing.id).pathExists, false, "失效路径 pathExists=false");
  assert.ok(proj.folders.some((n) => n.id === a.id), "getProject 应返回 folders 树");
});

test("文件夹：审计日志（创建/更新/删除 + folder targetType）", () => {
  const p = data.createProject({ name: "审计项目" });
  const a = data.createFolder(p.id, { name: "审A" });
  data.updateFolder(p.id, a.id, { name: "审A改" });
  data.deleteFolder(p.id, a.id);
  const audit = data.listAuditLogs(p.id, {});
  const actions = new Set(audit.items.map((x) => x.action));
  ["创建文件夹", "更新文件夹", "删除文件夹"].forEach((x) => assert.ok(actions.has(x), "应有审计动作 " + x));
  const folderLogs = audit.items.filter((x) => x.targetType === "folder");
  assert.ok(folderLogs.length >= 3, "文件夹操作应记 targetType=folder");
});

// ===== 方案批量=====
test("方案批量：create 整体回滚 / update·delete 逐条独立 + 状态冻结", () => {
  const proj = data.createProject({ name: "方案批量测试项目" });
  const pid = proj.id;
  const req = data.createRequirement(pid, { name: "关联需求" });
  const task = data.createTask(pid, { name: "关联任务" });

  // 1. 批量创建：全成（含关联）
  const created = data.createPlans(pid, [
    { title: "批量方案一", content: "<p>一</p>", requirementIds: [req.id] },
    { title: "批量方案二", taskIds: [task.id] },
    { title: "批量方案三" },
  ]);
  assert.equal(created.length, 3);
  assert.equal(created[0].status, "草稿");
  assert.deepEqual(created[0].requirements.map((r) => r.id), [req.id]);

  // 2. 批量创建：标题缺失 → 整体回滚
  assert.throws(() => data.createPlans(pid, [
    { title: "会回滚的方案" },
    { title: "  " },
  ]), /第 2 个方案/);
  assert.equal(data.listPlans(pid, {}).total, 3, "整体回滚后不应产生新方案");

  // 3. 批量创建：空列表 / 超 50 拒绝
  assert.throws(() => data.createPlans(pid, []), /不能为空/);
  assert.throws(() => data.createPlans(pid, Array.from({ length: 51 }, (_, i) => ({ title: `t${i}` }))), /50/);

  // 4. 批量更新：状态流转全成 + 编辑约束逐条生效
  const [p1, p2, p3] = created;
  const upd = data.updatePlans(pid, [
    { id: p1.id, status: "已采纳" },
    { id: p2.id, title: "批量方案二改" },
    { id: p3.id, status: "非法状态" },
  ]);
  assert.equal(upd.success.length, 2);
  assert.equal(upd.failed.length, 1);
  assert.match(upd.failed[0].error, /非法方案状态/);
  assert.equal(data.getPlan(pid, p1.id).status, "已采纳");
  assert.equal(data.getPlan(pid, p2.id).title, "批量方案二改");

  // 4.5 p1 已采纳 → 一键转任务（制造「已转任务 + 任务存在」的冻结前提）
  data.convertPlanToTask(pid, p1.id);

  // 5. 状态冻结逐条生效：p1 已转任务，编辑标题/改状态都应失败，但不影响 p3 流转
  const frozen = data.updatePlans(pid, [
    { id: p1.id, title: "不应生效", content: "<p>x</p>" },
    { id: p1.id, status: "草稿" },
    { id: p3.id, status: "已废弃" },
  ]);
  assert.equal(frozen.success.length, 1);
  assert.equal(frozen.failed.length, 2);
  assert.match(frozen.failed[0].error, /仅「草稿 \/ 进行中」/);
  assert.match(frozen.failed[1].error, /冻结/);
  assert.equal(data.getPlan(pid, p1.id).title, "批量方案一", "冻结方案标题不应被改动");
  assert.equal(data.getPlan(pid, p3.id).status, "已废弃");

  // 6. 批量删除：仅草稿/已废弃可删，限制逐条生效
  const del = data.deletePlans(pid, [p1.id, p2.id, p3.id, p3.id]);
  assert.equal(del.success.length, 2);
  assert.equal(del.failed.length, 2);
  assert.match(del.failed[0].error, /仅「草稿 \/ 已废弃」/);
  assert.match(del.failed[1].error, /不存在/); // 重复删除
  assert.equal(data.listPlans(pid, {}).total, 1); // 仅剩 p1

  // 7. 边界：空列表 / 超 50 拒绝
  assert.throws(() => data.updatePlans(pid, []), /不能为空/);
  assert.throws(() => data.deletePlans(pid, []), /不能为空/);
  assert.throws(() => data.deletePlans(pid, Array.from({ length: 51 }, () => "x")), /50/);
});
