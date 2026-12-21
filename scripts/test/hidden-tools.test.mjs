/**
 * 隐藏工具清单（tools-hidden.json）测试
 * - 清单里的每个名字都必须对应 tools/ 下的真实工具文件（源码保留）
 * - 实际注册数 = 全量 - 隐藏数（V3.5.0：141 - 12 = 129）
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

test("隐藏工具清单：12 个名字均对应真实工具文件，且不重复", async () => {
  assert.ok(Array.isArray(hidden));
  assert.equal(new Set(hidden).size, hidden.length, "隐藏清单不应重复");
  const names = new Set(await allTools());
  for (const n of hidden) assert.ok(names.has(n), `隐藏工具 ${n} 在 tools/ 下找不到源码`);
});

test("隐藏工具：覆盖项目概览 6 个与消息中心 6 个，实际注册 129 个", async () => {
  const all = await allTools();
  const hiddenSet = new Set(hidden);
  const visible = all.filter((n) => !hiddenSet.has(n));
  for (const n of [
    "ask_project",
    "generate_report",
    "get_project_risks",
    "get_project_summaries",
    "list_project_risks",
    "summarize_project",
    "list_messages",
    "get_message_unread_count",
    "get_message_config",
    "update_message_config",
    "mark_message_read",
    "delete_message",
  ]) {
    assert.ok(hiddenSet.has(n), `应隐藏 ${n}`);
  }
  assert.equal(hidden.length, 12);
  assert.equal(visible.length, all.length - 12);
});
