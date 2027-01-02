/**
 * 知识库（V3.5.0）测试
 * 覆盖：路径越界 / 文件名校验 / 列目录（文件夹居上、只展示支持类型）
 *       / 新建知识点（同名拒绝）/ 路由读写流程（配置 → 列表 → 创建 → 读 → 原始流）
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { registerKnowledgeRoutes } from "../../routes/modules/knowledge.js";
import {
  resolveInside,
  validateEntryName,
  kbKindOfExt,
  listKbDir,
  writeKbFile,
  extOf,
  isKbVisibleFile,
} from "../../lib/kb-io.js";

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));

function mockApp() {
  const routes = new Map();
  return {
    routes,
    app: {
      get(p, h) { routes.set("GET " + p, h); },
      post(p, h) { routes.set("POST " + p, h); },
    },
  };
}
function mockCtx({ query = {}, body = {} } = {}) {
  return {
    req: { query: (k) => query[k], json: async () => body },
    json: (obj, status = 200) => ({ status, body: obj }),
    body: (bytes, status = 200, headers = {}) => ({ status, raw: bytes, headers }),
  };
}

test("知识库路径：resolveInside 只允许根目录内的相对路径", () => {
  const root = path.resolve(tmp("neo-pm-kbpath-"));
  assert.equal(resolveInside(root, ""), root);
  assert.equal(resolveInside(root, "a/b.md"), path.join(root, "a", "b.md"));
  assert.equal(resolveInside(root, "a\\b.md"), path.join(root, "a", "b.md"));
  assert.equal(resolveInside(root, "../outside.md"), null);
  assert.equal(resolveInside(root, "a/../../outside.md"), null);
  assert.equal(resolveInside(root, "C:\\Windows\\win.ini"), null);
});

test("知识库文件名校验与类型识别", () => {
  assert.equal(validateEntryName("知识点"), "");
  assert.equal(validateEntryName("知识点.md"), "");
  assert.match(validateEntryName("a/b"), /不能包含/);
  assert.match(validateEntryName("a:b"), /不能包含/);
  assert.match(validateEntryName(""), /不能为空/);
  assert.match(validateEntryName("con"), /保留名/);
  assert.equal(extOf("简历.DOCX"), "docx");
  assert.equal(kbKindOfExt("md"), "md");
  assert.equal(kbKindOfExt("docx"), "docx");
  assert.equal(kbKindOfExt("doc"), "doc");
  assert.equal(kbKindOfExt("png"), "image");
  assert.equal(kbKindOfExt("pdf"), "pdf");
  assert.equal(kbKindOfExt("zip"), null);
  assert.equal(isKbVisibleFile("a.zip"), false);
  assert.equal(isKbVisibleFile("a.HTML"), true);
});

test("知识库列目录：文件夹居上、只展示支持类型、文件夹与文件排序", async () => {
  const root = tmp("neo-pm-kblist-");
  fs.mkdirSync(path.join(root, "子目录"));
  fs.mkdirSync(path.join(root, "assets"));
  fs.writeFileSync(path.join(root, "b.md"), "# B");
  fs.writeFileSync(path.join(root, "a.txt"), "hello");
  fs.writeFileSync(path.join(root, "pic.PNG"), Buffer.from([1, 2, 3]));
  fs.writeFileSync(path.join(root, "data.json"), "{\"a\":1}");
  fs.writeFileSync(path.join(root, "ignore.zip"), "zip");
  fs.writeFileSync(path.join(root, "x.pdf"), "%PDF");
  fs.writeFileSync(path.join(root, "sub.md"), "root file"); // 不放在子目录，避免冲突

  const r = await listKbDir(root, "");
  assert.equal(r.dir, "");
  assert.equal(r.parent, null);
  assert.equal(r.entries.length, 8);
  assert.equal(r.entries[0].isDir, true);
  assert.equal(r.entries[1].isDir, true);
  assert.deepEqual(r.entries.slice(0, 2).map((e) => e.name), ["子目录", "assets"]);
  assert.ok(!r.entries.some((e) => e.name === "ignore.zip"), "不支持的类型不展示");
  const files = r.entries.filter((e) => !e.isDir).map((e) => e.name);
  assert.deepEqual(files, ["a.txt", "b.md", "data.json", "pic.PNG", "sub.md", "x.pdf"]);
  const pic = r.entries.find((e) => e.name === "pic.PNG");
  assert.equal(pic.kind, "image");
  assert.equal(pic.rel, "pic.PNG");

  const sub = await listKbDir(root, "子目录");
  assert.equal(sub.dir, "子目录");
  assert.equal(sub.parent, "");
  assert.deepEqual(sub.entries, []);
});

test("知识库列目录：过滤隐藏目录与隐藏文件（点开头 / Windows 隐藏属性）", async () => {
  const root = tmp("neo-pm-kbhidden-");
  fs.mkdirSync(path.join(root, ".git"));
  fs.writeFileSync(path.join(root, ".git", "config"), "x");
  fs.writeFileSync(path.join(root, ".env.md"), "# hidden file");
  fs.mkdirSync(path.join(root, "正常目录"));
  fs.writeFileSync(path.join(root, "正常.md"), "# ok");
  // Windows：带隐藏属性的目录 / 文件（名称不以点开头）
  const hiddenDir = path.join(root, "隐藏目录");
  const hiddenFile = path.join(root, "隐藏.md");
  fs.mkdirSync(hiddenDir);
  fs.writeFileSync(hiddenFile, "# hidden attr");
  if (process.platform === "win32") {
    execFileSync("attrib", ["+h", hiddenDir]);
    execFileSync("attrib", ["+h", hiddenFile]);
  }

  const r = await listKbDir(root, "");
  assert.deepEqual(r.entries.map((e) => e.name), ["正常目录", "正常.md"]);
});

test("知识库列目录：目录不存在报错", async () => {
  const root = tmp("neo-pm-kbnodir-");
  await assert.rejects(() => listKbDir(root, "no-such-dir"), /目录不存在/);
});

test("知识库新建文件：写入内容且同名拒绝覆盖", async () => {
  const root = tmp("neo-pm-kbwrite-");
  const scratch = tmp("neo-pm-kbscratch-");
  const saved = await writeKbFile(root, "", "新知识点.md", "# 标题\n正文", scratch);
  assert.equal(saved.rel, "新知识点.md");
  assert.equal(fs.readFileSync(path.join(root, "新知识点.md"), "utf-8"), "# 标题\n正文");
  await assert.rejects(() => writeKbFile(root, "", "新知识点.md", "覆盖", scratch), /同名文件已存在/);
  await assert.rejects(() => writeKbFile(root, "", "../evil.md", "x", scratch), /不能包含/);
});

test("知识库路由：配置 → 列表 → 新建 → 读取 → 原始流", async () => {
  const dataDir = tmp("neo-pm-kbdata-");
  const root = tmp("neo-pm-kbroot-");
  fs.writeFileSync(path.join(root, "readme.md"), "# 你好\n\n- 条目");

  const { app, routes } = mockApp();
  registerKnowledgeRoutes(app, { dataDir });
  const call = async (method, route, opts) => {
    const h = routes.get(method + " " + route);
    assert.ok(h, `缺少路由 ${method} ${route}`);
    return await h(mockCtx(opts));
  };

  // 未配置
  let r = await call("GET", "/api/kb/config");
  assert.equal(r.body.ok, true);
  assert.equal(r.body.data.rootDir, "");

  // 设置不存在的目录 → 拒绝
  r = await call("POST", "/api/kb/config", { body: { rootDir: path.join(root, "不存在") } });
  assert.equal(r.body.ok, false);

  // 设置有效目录 → 持久化
  r = await call("POST", "/api/kb/config", { body: { rootDir: root } });
  assert.equal(r.body.ok, true);
  assert.equal(r.body.data.rootDir, path.resolve(root));

  // 列目录
  r = await call("GET", "/api/kb/list", { query: { dir: "" } });
  assert.equal(r.body.ok, true);
  assert.equal(r.body.data.entries.length, 1);
  assert.equal(r.body.data.entries[0].name, "readme.md");

  // 新建知识点（md）
  r = await call("POST", "/api/kb/create", { body: { dir: "", name: "新建知识点", type: "md", content: "# 新知识点\n\n内容" } });
  assert.equal(r.body.ok, true);
  assert.equal(r.body.data.name, "新建知识点.md");
  assert.ok(fs.existsSync(path.join(root, "新建知识点.md")));

  // 同名再次创建 → 拒绝（不覆盖）
  r = await call("POST", "/api/kb/create", { body: { dir: "", name: "新建知识点.md", type: "md", content: "x" } });
  assert.equal(r.body.ok, false);
  assert.match(r.body.error, /同名文件已存在/);

  // 读 md → 渲染为 HTML
  r = await call("GET", "/api/kb/read", { query: { path: "新建知识点.md" } });
  assert.equal(r.body.ok, true);
  assert.equal(r.body.data.kind, "md");
  assert.match(r.body.data.html, /新知识点/);

  // 读 txt
  fs.writeFileSync(path.join(root, "note.txt"), "纯文本");
  r = await call("GET", "/api/kb/read", { query: { path: "note.txt" } });
  assert.equal(r.body.ok, true);
  assert.equal(r.body.data.kind, "text");
  assert.equal(r.body.data.text, "纯文本");

  // 卡片首屏预览（列表卡片用）：md 返回 html、html 去标签、txt 文本、图片不出文本
  fs.writeFileSync(path.join(root, "page.html"), "<h1>Hi</h1>");
  r = await call("GET", "/api/kb/preview", { query: { path: "readme.md" } });
  assert.equal(r.body.ok, true);
  assert.equal(r.body.data.kind, "md");
  assert.match(r.body.data.html, /你好/);
  r = await call("GET", "/api/kb/preview", { query: { path: "page.html" } });
  assert.equal(r.body.ok, true);
  assert.ok(!r.body.data.text.includes("<h1"), "html 首屏预览应去标签");
  assert.match(r.body.data.text, /Hi/);
  r = await call("GET", "/api/kb/preview", { query: { path: "note.txt" } });
  assert.equal(r.body.ok, true);
  assert.equal(r.body.data.text, "纯文本");
  r = await call("GET", "/api/kb/preview", { query: { path: "p.png" } });
  assert.equal(r.body.ok, true);
  assert.equal(r.body.data.kind, "image");
  assert.equal(r.body.data.html, undefined);

  // 读 html 原文（走 srcdoc，不由后端渲染）
  fs.writeFileSync(path.join(root, "page.html"), "<h1>Hi</h1>");
  r = await call("GET", "/api/kb/read", { query: { path: "page.html" } });
  assert.equal(r.body.ok, true);
  assert.equal(r.body.data.kind, "html");
  assert.equal(r.body.data.text, "<h1>Hi</h1>");

  // 原始流（PDF / 图片）
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  fs.writeFileSync(path.join(root, "p.png"), png);
  r = await call("GET", "/api/kb/raw", { query: { path: "p.png" } });
  assert.equal(r.status, 200);
  assert.equal(r.headers["Content-Type"], "image/png");
  assert.deepEqual(Buffer.from(r.raw), png);
  r = await call("GET", "/api/kb/read", { query: { path: "p.png" } });
  assert.equal(r.body.data.raw, true);

  // 路径穿越 → 拒绝
  r = await call("GET", "/api/kb/read", { query: { path: "../secret.md" } });
  assert.equal(r.body.ok, false);
});
