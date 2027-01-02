/**
 * 隐藏工具清单（tools-hidden.json）测试
 * - 清单里的每个名字都必须对应 tools/ 下的真实工具文件（源码保留）
 * - 增删改只保留批量版：单条工具隐藏、批量工具注册
 * - 审计查询与项目关联会话工具不再注册
 * - 实际注册数 = 全量 - 隐藏数 = 103
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "../..");
const hiddenJson = JSON.parse(fs.readFileSync(path.join(ROOT, "tools-hidden.json"), "utf-8"));
const hidden = hiddenJson.hidden;

async function allTools() {
  const dir = path.join(ROOT, "tools");
  const names = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".js"))) {
    const mod = await import(pathToFileURL(path.join(dir, f)).href);
    if (mod && typeof mod.name === "string" && typeof mod.execute === "function") names.push(mod.name);
  }
  return names;
}

test("隐藏工具清单：每个名字均对应真实工具文件，且不重复", async () => {
  assert.ok(Array.isArray(hidden));
  assert.equal(new Set(hidden).size, hidden.length, "隐藏清单不应重复");
  const names = new Set(await allTools());
  for (const n of hidden) assert.ok(names.has(n), `隐藏工具 ${n} 在 tools/ 下找不到源码`);
});

test("隐藏工具：单条增删改隐藏、批量版在册，实际注册 74 个", async () => {
  const all = await allTools();
  const hiddenSet = new Set(hidden);
  const visible = all.filter((n) => !hiddenSet.has(n));
  const visibleSet = new Set(visible);

  // 1) 单条增删改（隐藏） ↔ 批量版（注册）
  const pairs = [
    ["create_task", "create_tasks"],
    ["create_annotation", "create_annotations"],
    ["create_plan", "create_plans"],
    ["create_requirement", "create_requirements"],
    ["create_verification", "create_verifications"],
    ["add_comment", "add_comments"],
    ["add_customer_file", "add_customer_files"],
    ["add_verification_item", "create_verification_items"],
    ["update_task", "update_tasks"],
    ["update_annotation", "update_annotations"],
    ["update_comment", "update_comments"],
    ["update_plan", "update_plans"],
    ["update_requirement", "update_requirements"],
    ["update_requirement_status", "update_requirement_statuses"],
    ["update_verification_item", "update_verification_items"],
    ["delete_task", "delete_tasks"],
    ["delete_annotation", "delete_annotations"],
    ["delete_comment", "delete_comments"],
    ["delete_plan", "delete_plans"],
    ["delete_requirement", "delete_requirements"],
    ["delete_verification", "delete_verifications"],
    ["delete_verification_item", "delete_verification_items"],
    ["quick_task_add", "create_quick_tasks"],
    ["quick_task_update", "update_quick_tasks"],
    ["quick_task_delete", "delete_quick_tasks"],
    ["create_project", "create_projects"],
    ["update_project", "update_projects"],
    ["delete_project", "delete_projects"],
    ["create_note", "create_notes"],
    ["update_note", "update_notes"],
    ["delete_note", "delete_notes"],
    ["create_member", "create_members"],
    ["update_member", "update_members"],
    ["delete_member", "delete_members"],
    ["create_customer", "create_customers"],
    ["update_customer", "update_customers"],
    ["delete_customer", "delete_customers"],
    ["create_verification_category", "create_verification_categories"],
    ["rename_verification_category", "rename_verification_categories"],
    ["delete_verification_category", "delete_verification_categories"],
    ["update_verification", "update_verifications"],
    ["quick_task_convert", "convert_quick_tasks"],
  ];
  for (const [single, batch] of pairs) {
    assert.ok(hiddenSet.has(single), `单条 ${single} 应隐藏`);
    assert.ok(visibleSet.has(batch), `批量 ${batch} 应注册`);
  }

  // 2) 审计查询与项目关联会话工具不再注册
  for (const n of ["list_audit_logs", "link_project_session", "unlink_project_session", "list_project_sessions"]) {
    assert.ok(hiddenSet.has(n), `${n} 应隐藏`);
    assert.ok(!visibleSet.has(n), `${n} 不应注册`);
  }

  // 2b) 本版再删除：项目文件与文件夹、方案转任务、字典增删改（字典只留查找）
  for (const n of [
    "register_project_files", "move_project_files", "delete_project_files",
    "create_project_folders", "update_project_folders", "delete_project_folders",
    "convert_plans_to_tasks",
    "create_dict_categories", "update_dict_categories", "delete_dict_categories",
    "create_dict_items", "update_dict_items", "delete_dict_items",
  ]) {
    assert.ok(hiddenSet.has(n), `${n} 应隐藏`);
    assert.ok(!visibleSet.has(n), `${n} 不应注册`);
  }
  for (const n of ["list_dict_categories", "list_dict_items"]) {
    assert.ok(visibleSet.has(n), `字典查询 ${n} 应保留`);
  }

  // 2c) 本版再删 8 个：关联客户读写 / 文件读取 / 方案导入 / 断言验证 / 版本管理
  for (const n of [
    "get_project_customers", "set_project_customers", "read_project_file",
    "import_plan_files", "verify_assertion_items",
    "list_versions", "restore_versions", "set_version_labels",
  ]) {
    assert.ok(hiddenSet.has(n), `${n} 应隐藏`);
    assert.ok(!visibleSet.has(n), `${n} 不应注册`);
  }

  // 2d) 临时任务归档已改名批量命名：archive_quick_tasks 注册，旧名不再存在
  assert.ok(visibleSet.has("archive_quick_tasks"), "archive_quick_tasks 应注册");
  assert.ok(!visibleSet.has("quick_task_archive"), "quick_task_archive 旧名不应再注册");

  // 2e) 需求↔方案关联归到 update_plans.requirementIds；客户三张清单归到 get_customer
  for (const n of ["link_requirement_plans", "unlink_requirement_plans", "list_customer_files", "list_customer_notes", "list_customer_projects"]) {
    assert.ok(hiddenSet.has(n), `${n} 应隐藏`);
    assert.ok(!visibleSet.has(n), `${n} 不应注册`);
  }
  assert.ok(visibleSet.has("get_customer"), "get_customer 应保留");

  // 2f) 验证模块合并：list_verification_items → get_verification；toggle_verification_items / clear_verification_group → update / delete
  for (const n of ["list_verification_items", "toggle_verification_items", "clear_verification_group"]) {
    assert.ok(hiddenSet.has(n), `${n} 应隐藏`);
    assert.ok(!visibleSet.has(n), `${n} 不应注册`);
  }
  for (const n of ["get_verification", "update_verification_items", "delete_verification_items"]) {
    assert.ok(visibleSet.has(n), `${n} 应保留`);
  }

  // 3) v3.5.0 的 12 个隐藏工具仍在隐藏清单里
  for (const n of [
    "ask_project", "generate_report", "get_project_risks", "get_project_summaries",
    "list_project_risks", "summarize_project", "list_messages", "get_message_unread_count",
    "get_message_config", "update_message_config", "mark_message_read", "delete_message",
  ]) {
    assert.ok(hiddenSet.has(n), `应继续隐藏 ${n}`);
  }

  // 4) 注册数 = 全量 - 隐藏数 = 74
  assert.equal(visible.length, 74, "实际注册数应为 74");
  assert.equal(all.length - hidden.length, 74);
});

test("批量工具补齐单条能力：planIds / comment / archivedAll", async () => {
  const { parameters: ct } = await import("../../tools/create-tasks.js");
  assert.ok(ct.properties.tasks.items.properties.planIds, "create_tasks 应支持 planIds");

  const { parameters: ut } = await import("../../tools/update-tasks.js");
  assert.ok(ut.properties.tasks.items.properties.planIds, "update_tasks 应支持 planIds");

  const { parameters: uvi } = await import("../../tools/update-verification-items.js");
  assert.ok(uvi.properties.items.items.properties.comment, "update_verification_items 应支持 comment");
  assert.ok(uvi.properties.items.items.properties.done, "update_verification_items 应支持 done（合并勾选退回）");

  const { parameters: dvi } = await import("../../tools/delete-verification-items.js");
  assert.ok(dvi.properties.verificationId, "delete_verification_items 应支持按分组清空（verificationId）");
  assert.ok(dvi.properties.category, "delete_verification_items 应支持 category");

  const { parameters: dqt } = await import("../../tools/delete-quick-tasks.js");
  assert.ok(dqt.properties.archivedAll, "delete_quick_tasks 应支持 archivedAll");
});
