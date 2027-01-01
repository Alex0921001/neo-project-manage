import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createDataAccess } from "../../lib/data.js";

function freshData() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "neo-pm-cust-"));
  return { data: createDataAccess(dir), dir };
}

test("客户：增删改查 + 统计信息", () => {
  const { data } = freshData();
  const c = data.createCustomer({ name: "阿里", enName: "Alibaba", industry: "互联网" });
  assert.equal(c.name, "阿里");
  assert.equal(c.enName, "Alibaba");
  assert.equal(c.fileCount, 0);
  assert.equal(c.noteCount, 0);
  assert.equal(c.projectCount, 0);

  const upd = data.updateCustomer(c.id, { industry: "电商" });
  assert.equal(upd.industry, "电商");
  assert.equal(upd.name, "阿里", "未传的字段保持原值");

  const list = data.listCustomers();
  assert.equal(list.length, 1);
  assert.equal(data.listCustomers({ keyword: "阿里" }).length, 1);
  assert.equal(data.listCustomers({ keyword: "不存在" }).length, 0);
});

test("客户：名称必填且不可重名", () => {
  const { data } = freshData();
  data.createCustomer({ name: "腾讯" });
  assert.throws(() => data.createCustomer({ name: "" }), /不能为空/);
  assert.throws(() => data.createCustomer({ name: "   " }), /不能为空/);
  assert.throws(() => data.createCustomer({ name: "腾讯" }), /已存在/);
});

test("客户文件：登记 / 列表 / 删除", () => {
  const { data } = freshData();
  const c = data.createCustomer({ name: "字节" });
  const f = data.addCustomerFile(c.id, { path: "C:/tmp/需求文档.pdf" });
  assert.equal(f.name, "需求文档.pdf");
  assert.equal(f.path, "C:/tmp/需求文档.pdf");

  assert.equal(data.getCustomer(c.id).fileCount, 1);
  assert.equal(data.listCustomerFiles(c.id).length, 1);
  assert.equal(data.listCustomerFiles(c.id, { name: "需求" }).length, 1);
  assert.equal(data.listCustomerFiles(c.id, { name: "不存在" }).length, 0);

  data.deleteCustomerFile(c.id, f.id);
  assert.equal(data.getCustomer(c.id).fileCount, 0);
});

test("客户文件：ext 不依赖读盘 + size 可由路由层传入", () => {
  const { data } = freshData();
  const c = data.createCustomer({ name: "拼多多" });
  const f = data.addCustomerFile(c.id, { path: "Z:/not-exist/方案文档.DOCX", size: 2048 });
  assert.equal(f.ext, "docx", "读盘失败时 ext 也从路径名推导");
  assert.equal(f.size, 2048, "size 由路由层 hostFs 提供时优先采用");
  const f2 = data.addCustomerFile(c.id, { path: "Z:/not-exist/readme" });
  assert.equal(f2.ext, null, "无扩展名为 null");
  assert.equal(data.listCustomerFiles(c.id, { ext: "docx" }).length, 1);
  assert.equal(data.listCustomerFiles(c.id, { ext: "DOCX" }).length, 1, "大小写不敏感");
});

test("客户文件：批量登记上限与事务", () => {
  const { data } = freshData();
  const c = data.createCustomer({ name: "美团" });
  const items = Array.from({ length: 3 }, (_, i) => ({ path: `C:/tmp/f${i}.txt` }));
  const created = data.addCustomerFiles(c.id, items);
  assert.equal(created.length, 3);
  assert.equal(data.getCustomer(c.id).fileCount, 3);

  const tooMany = Array.from({ length: 51 }, (_, i) => ({ path: `C:/tmp/x${i}.txt` }));
  assert.throws(() => data.addCustomerFiles(c.id, tooMany), /最多登记 50/);

  // 中途有一条缺路径 → 整批回滚，不产生半截数据
  assert.throws(() => data.addCustomerFiles(c.id, [{ path: "C:/tmp/ok.txt" }, { path: "" }]));
  assert.equal(data.getCustomer(c.id).fileCount, 3, "失败批次不应写入");
});

test("客户备注：保留换行与空格", () => {
  const { data } = freshData();
  const c = data.createCustomer({ name: "京东" });
  const raw = "第一行\n  缩进第二行\n\n第三行  ";
  const n = data.createCustomerNote(c.id, { content: raw });
  assert.equal(n.content, raw, "入库不做 trim，换行与空格原样保留");

  const list = data.listCustomerNotes(c.id);
  assert.equal(list[0].content, raw);

  const upd = data.updateCustomerNote(c.id, n.id, { content: "改后\n内容" });
  assert.equal(upd.content, "改后\n内容");

  assert.throws(() => data.createCustomerNote(c.id, { content: "   " }), /不能为空/);

  data.deleteCustomerNote(c.id, n.id);
  assert.equal(data.listCustomerNotes(c.id).length, 0);
});

test("客户备注：富文本 HTML 与图片保留，脚本被清洗", () => {
  const { data } = freshData();
  const c = data.createCustomer({ name: "富文本客户" });
  const html = '<p>正文</p><img src="data:image/png;base64,AAAA"><script>alert(1)</script>';
  const n = data.createCustomerNote(c.id, { content: html });
  assert.ok(n.content.includes("<p>正文</p>"), "段落保留");
  assert.ok(n.content.includes("<img src=\"data:image/png;base64,AAAA\">"), "base64 图片保留");
  assert.ok(!n.content.includes("<script"), "script 标签被清洗");

  // 只要图片不要文字也算有内容
  const imgOnly = data.createCustomerNote(c.id, { content: '<p></p><img src="data:image/png;base64,AAAA">' });
  assert.ok(imgOnly.id, "纯图片备注可入库");

  // 更新同样清洗
  const upd = data.updateCustomerNote(c.id, n.id, { content: '<p>改</p><a href="javascript:alert(1)">x</a>' });
  assert.ok(!upd.content.includes("javascript:"), "javascript: 链接被拦");
});

test("客户删除：被项目引用时拒绝，归档也算引用", () => {
  const { data } = freshData();
  const c = data.createCustomer({ name: "小米" });
  const p = data.createProject({ name: "小米商城改版" });
  data.setProjectCustomers(p.id, [c.id]);

  assert.equal(data.getCustomer(c.id).projectCount, 1);
  assert.throws(() => data.deleteCustomer(c.id), /已被项目.*引用/);

  // 归档后仍然算引用
  data.updateProject(p.id, { archived: true });
  assert.throws(() => data.deleteCustomer(c.id), /已被项目.*引用/);
});

test("客户删除：删除关联项目后即可删除客户", () => {
  const { data } = freshData();
  const c = data.createCustomer({ name: "网易" });
  const p = data.createProject({ name: "网易云项目" });
  data.setProjectCustomers(p.id, [c.id]);

  data.deleteProject(p.id);
  assert.equal(data.getCustomer(c.id).projectCount, 0, "项目删除后关联行级联清除");
  assert.equal(data.deleteCustomer(c.id), true);
  assert.equal(data.getCustomer(c.id), null);
});

test("项目客户：多对多 + 全量覆盖 + 空数组清空", () => {
  const { data } = freshData();
  const c1 = data.createCustomer({ name: "客户A" });
  const c2 = data.createCustomer({ name: "客户B" });
  const p = data.createProject({ name: "多方项目" });

  data.setProjectCustomers(p.id, [c1.id, c2.id]);
  assert.equal(data.listProjectCustomers(p.id).length, 2);
  assert.equal(data.listCustomerProjects(c1.id).length, 1);

  // 重复 id 去重
  data.setProjectCustomers(p.id, [c1.id, c1.id]);
  assert.equal(data.listProjectCustomers(p.id).length, 1);

  // 清空
  data.setProjectCustomers(p.id, []);
  assert.equal(data.listProjectCustomers(p.id).length, 0);
});

test("客户项目列表：按开始时间倒序，无开始时间排最后", () => {
  const { data } = freshData();
  const c = data.createCustomer({ name: "客户C" });
  const p1 = data.createProject({ name: "早期项目", planStart: "2026-01-01" });
  const p2 = data.createProject({ name: "近期项目", planStart: "2026-06-01" });
  const p3 = data.createProject({ name: "无日期项目" });
  for (const p of [p1, p2, p3]) data.setProjectCustomers(p.id, [c.id]);

  const list = data.listCustomerProjects(c.id);
  assert.deepEqual(list.map((x) => x.name), ["近期项目", "早期项目", "无日期项目"]);
});

test("客户项目列表：带项目集名称，未归类为 null", () => {
  const { data } = freshData();
  const c = data.createCustomer({ name: "客户E" });
  const set = data.createDictItem({ categoryId: "project_set", name: "PM", value: "PM" });
  const p1 = data.createProject({ name: "有集项目", projectSetId: set.id });
  const p2 = data.createProject({ name: "无集项目" });
  data.setProjectCustomers(p1.id, [c.id]);
  data.setProjectCustomers(p2.id, [c.id]);

  const list = data.listCustomerProjects(c.id);
  const a = list.find((x) => x.name === "有集项目");
  const b = list.find((x) => x.name === "无集项目");
  assert.equal(a.projectSetId, set.id);
  assert.equal(a.projectSetName, "PM");
  assert.equal(b.projectSetId, null);
  assert.equal(b.projectSetName, null);
});

test("项目客户：不存在的客户 id 报错且不产生部分写入", () => {
  const { data } = freshData();
  const c = data.createCustomer({ name: "客户D" });
  const p = data.createProject({ name: "测试项目" });
  assert.throws(() => data.setProjectCustomers(p.id, [c.id, "__not_exist__"]), /不存在/);
  assert.equal(data.listProjectCustomers(p.id).length, 0, "校验失败不应写入任何关联");
});
