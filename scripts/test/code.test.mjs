/**
 * 代码管理（代码仓库登记 / 命令执行 / git）：数据层测试
 *
 * 覆盖：批量登记与去重、别名默认值、项目集与项目/客户关联、编辑、删除级联、
 * 命令 CRUD、cmd / powershell 执行、git 提交树与提交。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createDataAccess } from "../../lib/data.js";

const mkTmp = (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

function hasGit() {
  try {
    execFileSync("git", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function gitRunner(cwd) {
  return (args) => execFileSync("git", args, { cwd, stdio: "ignore" });
}

test("代码仓库：批量登记 / 去重 / 别名默认 / 关联回写 / 编辑 / 删除级联", () => {
  const dataDir = mkTmp("neopm-code-");
  const dirA = mkTmp("neopm-code-a-");
  const dirB = mkTmp("neopm-code-b-");
  const fileC = path.join(mkTmp("neopm-code-c-"), "a.txt");
  fs.writeFileSync(fileC, "x");
  const A = createDataAccess(dataDir);
  try {
    const cust = A.createCustomer({ name: "客户甲" });
    const proj1 = A.createProject({ name: "项目一" });
    const proj2 = A.createProject({ name: "项目二" });
    const ps = A.createDictItem({ categoryId: "project_set", name: "代码集", value: "code-set" });

    const r = A.createCodeRepos([
      { path: dirA, projectSetId: ps.id, projectIds: [proj1.id, proj2.id], customerIds: [cust.id], remark: "主仓库" },
      { path: dirA, alias: "重复" }, // 同批重复路径
      { path: fileC }, // 文件不是文件夹
      { path: path.join(dirA, "no-such-sub") }, // 不存在
      { path: dirB, alias: "仓库B" },
    ]);
    assert.equal(r.created.length, 2);
    assert.equal(r.skipped.length, 3);
    assert.ok(r.skipped.some((s) => s.reason.includes("已登记")));
    assert.ok(r.skipped.some((s) => s.reason.includes("只支持拖入文件夹")));
    assert.ok(r.skipped.some((s) => s.reason.includes("不存在")));

    const a = r.created.find((x) => x.path === path.resolve(dirA));
    assert.equal(a.alias, path.basename(dirA), "别名默认取文件夹名");
    assert.equal(a.projectSetId, ps.id);
    assert.equal(a.projectSetName, "代码集");
    assert.deepEqual(a.projects.map((p) => p.name).sort(), ["项目一", "项目二"]);
    assert.deepEqual(a.customers.map((c) => c.id), [cust.id]);
    assert.equal(a.remark, "主仓库");

    // 项目集被代码仓库引用时不可删
    assert.throws(() => A.deleteDictItem(ps.id), /无法删除|个项目/);

    // 再次登记同一路径（大小写差异也判重）
    const again = A.createCodeRepos([{ path: path.resolve(dirA).toUpperCase() }]);
    assert.equal(again.created.length, 0);
    assert.equal(again.skipped[0].reason, "该目录已登记");

    // 编辑：改名 / 清项目集 / 换关联
    const up = A.updateCodeRepo(a.id, { alias: "改名后", projectSetId: "", projectIds: [proj2.id], customerIds: [], remark: "备注2" });
    assert.equal(up.alias, "改名后");
    assert.equal(up.projectSetId, null);
    assert.deepEqual(up.projects.map((p) => p.id), [proj2.id]);
    assert.deepEqual(up.customers, []);
    assert.equal(up.remark, "备注2");

    // 命令 CRUD + 删除仓库级联清命令
    const cmd = A.addCodeCommand(a.id, { name: "列目录", command: "dir", remark: "看文件" });
    assert.equal(cmd.name, "列目录");
    assert.equal(A.listCodeCommands(a.id).length, 1);
    const cmd2 = A.updateCodeCommand(a.id, cmd.id, { remark: "改备注" });
    assert.equal(cmd2.remark, "改备注");
    assert.throws(() => A.addCodeCommand(a.id, { name: "", command: "dir" }), /名称不能为空/);
    A.deleteCodeRepo(a.id);
    assert.throws(() => A.listCodeCommands(a.id), /代码仓库不存在/, "删仓库后其命令已级联清除");
    assert.equal(A.listCodeRepos().length, 1);
  } finally {
    A.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(dirA, { recursive: true, force: true });
    fs.rmSync(dirB, { recursive: true, force: true });
    fs.rmSync(path.dirname(fileC), { recursive: true, force: true });
  }
});

test("代码仓库 ↔ 项目 / 客户：多对多覆盖关联与删除级联", () => {
  const dataDir = mkTmp("neopm-code-link-");
  const dirA = mkTmp("neopm-code-la-");
  const dirB = mkTmp("neopm-code-lb-");
  const A = createDataAccess(dataDir);
  try {
    const proj = A.createProject({ name: "项目甲" });
    const cust = A.createCustomer({ name: "客户乙" });
    const { created } = A.createCodeRepos([{ path: dirA }, { path: dirB }]);
    const [ra, rb] = created;

    // 项目侧：覆盖语义
    const linked = A.setProjectCodeRepos(proj.id, [ra.id, rb.id]);
    assert.equal(linked.length, 2);
    assert.equal(A.setProjectCodeRepos(proj.id, [rb.id]).length, 1);
    assert.equal(A.listProjectCodeRepos(proj.id)[0].id, rb.id);
    assert.equal(A.setProjectCodeRepos(proj.id, []).length, 0);

    // 客户侧
    A.setCustomerCodeRepos(cust.id, [ra.id]);
    assert.deepEqual(A.listCustomerCodeRepos(cust.id).map((x) => x.id), [ra.id]);

    // 删除客户：关联行清掉，仓库保留
    A.setProjectCodeRepos(proj.id, [ra.id]);
    A.deleteCustomer(cust.id);
    assert.equal(A.listCodeRepos().length, 2);
    assert.equal(A.listCustomerCodeRepos(cust.id).length, 0);

    // 删除项目：关联行清掉
    A.deleteProject(proj.id);
    assert.equal(A.listProjectCodeRepos(proj.id).length, 0);
  } finally {
    A.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(dirA, { recursive: true, force: true });
    fs.rmSync(dirB, { recursive: true, force: true });
  }
});

test("命令执行：cmd 与 powershell 各跑一条 echo", { skip: process.platform !== "win32" }, async () => {
  const dataDir = mkTmp("neopm-code-run-");
  const dirA = mkTmp("neopm-code-run-dir-");
  const A = createDataAccess(dataDir);
  try {
    const { created } = A.createCodeRepos([{ path: dirA }]);
    const repo = created[0];
    const cmdCmd = A.addCodeCommand(repo.id, { name: "cmd-echo", command: "echo hello-code" });
    const psCmd = A.addCodeCommand(repo.id, { name: "ps-echo", command: "Write-Output hello-code" });

    const r1 = await A.runCodeCommand(repo.id, cmdCmd.id, "cmd");
    assert.equal(r1.exitCode, 0);
    assert.ok(r1.output.includes("hello-code"), "cmd 输出应包含 echo 文本");

    const r2 = await A.runCodeCommand(repo.id, psCmd.id, "powershell");
    assert.equal(r2.exitCode, 0);
    assert.ok(r2.output.includes("hello-code"), "powershell 输出应包含 Write-Output 文本");

    // 非法 shell
    await assert.rejects(() => A.runCodeCommand(repo.id, cmdCmd.id, "bash"), /只支持 cmd 或 powershell/);
  } finally {
    A.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(dirA, { recursive: true, force: true });
  }
});

test("Git：提交树读取与提交（有改动成功 / 无改动报错）", { skip: process.platform !== "win32" || !hasGit() }, async () => {
  const dataDir = mkTmp("neopm-code-git-");
  const dirA = mkTmp("neopm-code-git-dir-");
  const A = createDataAccess(dataDir);
  try {
    const run = gitRunner(dirA);
    run(["init"]);
    run(["config", "user.email", "test@example.com"]);
    run(["config", "user.name", "tester"]);
    fs.writeFileSync(path.join(dirA, "readme.md"), "# init\n");
    run(["add", "-A"]);
    run(["commit", "-m", "init commit"]);

    const { created } = A.createCodeRepos([{ path: dirA }]);
    const repo = created[0];

    const g = await A.getCodeGitLog(repo.id);
    assert.equal(g.isGit, true);
    assert.ok(g.commits.length >= 1);
    assert.equal(g.commits[0].subject, "init commit");

    // 无改动提交 → 报错不产生空提交
    await assert.rejects(() => A.commitCodeRepo(repo.id, "no change"), /没有可提交的内容/);
    // message 为空
    await assert.rejects(() => A.commitCodeRepo(repo.id, "   "), /请填写提交信息/);

    // 有改动（含未跟踪文件）→ 成功
    fs.writeFileSync(path.join(dirA, "new-file.txt"), "hello\n");
    const res = await A.commitCodeRepo(repo.id, "add new file");
    assert.ok(res.hash, "返回提交 hash");
    const g2 = await A.getCodeGitLog(repo.id);
    assert.equal(g2.commits[0].subject, "add new file");

    // 非 git 目录
    const plain = mkTmp("neopm-code-plain-");
    const second = A.createCodeRepos([{ path: plain }]).created[0];
    const g3 = await A.getCodeGitLog(second.id);
    assert.equal(g3.isGit, false);
    await assert.rejects(() => A.commitCodeRepo(second.id, "x"), /不是 git 仓库/);
    fs.rmSync(plain, { recursive: true, force: true });
  } finally {
    A.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(dirA, { recursive: true, force: true });
  }
});
