/**
 * 数据导入导出（zip）：导出→导入回环、按名称去重、知识库 needKbRoot / 放弃 / 写入
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createDataAccess } from "../../lib/data.js";

function mkTmp(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("导入导出：全量导出→新库导入（按名称去重）→知识库弹窗流程", () => {
  const tmpA = mkTmp("neopm-tr-a-");
  const tmpB = mkTmp("neopm-tr-b-");
  const kbDir = mkTmp("neopm-kb-");
  const A = createDataAccess(tmpA);
  const B = createDataAccess(tmpB);
  try {
    // A 库造数据
    const cat = A.createDictCategory({ name: "优先级" });
    A.createDictItem({ categoryId: cat.id, name: "高", value: "high" });
    const ps = A.createDictItem({ categoryId: "project_set", name: "集合A", value: "set-a" });
    const cust = A.createCustomer({ name: "客户甲" });
    A.createQuickTask({ content: "临时一" });

    const p = A.createProject({ name: "项目甲", description: "d", projectSetId: ps.id });
    const t = A.createTask(p.id, { name: "任务1" });
    A.createTask(p.id, { name: "子任务", parentTaskId: t.id });
    A.createAnnotation(p.id, t.id, { content: "批注1", kind: "note" });
    const plan = A.createPlan(p.id, "方案诞生", "<p>c</p>");
    A.createRequirement(p.id, { name: "需求1" });
    A.createNote(p.id, { content: "备注1" });
    const card = A.createVerification(p.id, { name: "验证卡" });
    A.createVerificationItem(p.id, card.id, { content: "验证项1" });
    A.addComment(p.id, "plan", plan.id, "评论1");
    const fpath = path.join(tmpA, "demo.txt");
    fs.writeFileSync(fpath, "hello");
    A.addFile(p.id, fpath);
    A.setProjectCustomers(p.id, [cust.id]);

    fs.writeFileSync(path.join(kbDir, "a.md"), "# hello");
    fs.mkdirSync(path.join(kbDir, "sub"));
    fs.writeFileSync(path.join(kbDir, "sub", "b.txt"), "bbb");
    // 隐藏项不参与导出（.git 等点开头目录 / 文件）
    fs.mkdirSync(path.join(kbDir, ".git"));
    fs.writeFileSync(path.join(kbDir, ".git", "config"), "git");
    fs.writeFileSync(path.join(kbDir, ".hidden.md"), "x");
    fs.writeFileSync(path.join(tmpA, "kb-config.json"), JSON.stringify({ rootDir: kbDir }));

    // 导出
    const { buffer, manifest } = A.exportBundle(["quick", "projects", "customers", "dict", "kb"]);
    assert.equal(manifest.counts.projects, 1);
    assert.equal(manifest.counts.kbFiles, 2);
    assert.equal(manifest.counts.quickTasks, 1);

    // B 未设置知识库根目录 → needKbRoot（不导入）
    const need = B.importBundle(buffer, { kbMode: "auto" });
    assert.equal(need.needKbRoot, true);
    assert.equal(need.kbFileCount, 2);
    assert.equal(B.listProjects().length, 0, "needKbRoot 时应未导入任何数据");

    // 放弃知识库 → 只导入其他数据
    const s1 = B.importBundle(buffer, { kbMode: "skip" });
    assert.equal(s1.projects.created, 1);
    assert.equal(s1.tasks, 2);
    assert.equal(s1.customers.created, 1);
    assert.equal(s1.quickTasks.created, 1);
    assert.equal(s1.dictCategories.created, 1);
    assert.equal(s1.dictCategories.skipped, 2, "内置分类（项目集 / 常用命令）同名跳过");
    assert.equal(s1.dictItems.created, 2);
    assert.equal(s1.dictItems.skipped, 6, "常用命令内置明细同名跳过");
    assert.equal(s1.kbFiles, 0);

    const bp = B.listProjects();
    assert.equal(bp.length, 1);
    assert.equal(bp[0].name, "项目甲");
    const psB = B.listProjectSets().find((s) => s.name === "集合A");
    assert.ok(psB, "项目集明细已导入");
    assert.equal(bp[0].projectSetId, psB.id, "项目的 project_set_id 重映射到新明细 id");
    const detail = B.getProject(bp[0].id);
    assert.equal(detail.tasks.length, 1, "顶层任务 1 个");
    assert.equal(detail.tasks[0].subtasks?.length, 1, "子任务挂在父任务下");
    const bCust = B.listCustomers().find((c) => c.name === "客户甲");
    assert.equal(B.listCustomerProjects(bCust.id).length, 1, "项目↔客户关联已导入");

    // 再次导入同一包 → 全部按名称跳过
    const s2 = B.importBundle(buffer, { kbMode: "skip" });
    assert.deepEqual(s2.projects, { created: 0, skipped: 1 });
    assert.deepEqual(s2.customers, { created: 0, skipped: 1 });
    assert.deepEqual(s2.quickTasks, { created: 0, skipped: 1 });
    assert.equal(s2.dictItems.created, 0);
    assert.equal(B.listProjects().length, 1, "重复导入不产生重复项目");

    // 设置根目录后导入知识库文件
    const kbB = path.join(tmpB, "kb");
    fs.mkdirSync(kbB, { recursive: true });
    fs.writeFileSync(path.join(tmpB, "kb-config.json"), JSON.stringify({ rootDir: kbB }));
    const s3 = B.importBundle(buffer, { kbMode: "use" });
    assert.equal(s3.kbFiles, 2);
    assert.equal(fs.readFileSync(path.join(kbB, "sub", "b.txt"), "utf-8"), "bbb");
  } finally {
    A.close();
    B.close();
    fs.rmSync(tmpA, { recursive: true, force: true });
    fs.rmSync(tmpB, { recursive: true, force: true });
    fs.rmSync(kbDir, { recursive: true, force: true });
  }
});

test("导入导出：非法压缩包直接拒绝", () => {
  const tmp = mkTmp("neopm-tr-c-");
  const D = createDataAccess(tmp);
  try {
    assert.throws(() => D.importBundle(Buffer.from("not a zip")), /zip|压缩/);
  } finally {
    D.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
