// 冒烟服务 v2：按真实宿主路径挂载，让前端 runtime.js 识别为 v2 App
//   /api/apps/<id>/ui/...     → 静态资源
//   /api/apps/<id>/routes/... → 业务 API（转发到内部 /api/... 处理）
// 用 node:http，不依赖 hono；数据走真实 lib/data.js，独立临时目录。
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDataAccess } from "../lib/data.js";
import { registerKnowledgeRoutes } from "../routes/modules/knowledge.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const APP_ID = "neo-project-manage-v2";
const PREFIX = `/api/apps/${APP_ID}`;
const dataDir = process.env.SMOKE_DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), "neo-pm-smoke-"));
const port = Number(process.env.SMOKE_PORT || 5199);
const uiDir = process.env.SMOKE_UI_DIR || path.join(ROOT, "dist", "neo-project-manage-v2", "ui");

const data = createDataAccess(dataDir);

// 知识库路由：直接复用真实路由模块（用一个最小 app 收集器接住注册）
const kbRoutes = new Map();
registerKnowledgeRoutes(
  {
    get: (p, h) => kbRoutes.set("GET " + p, h),
    post: (p, h) => kbRoutes.set("POST " + p, h),
  },
  { dataDir }
);

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(body) });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { resolve({}); }
    });
  });
}
const MIME = { js: "text/javascript", css: "text/css", html: "text/html", png: "image/png", svg: "image/svg+xml" };

/** 业务 API 分发（p 已去掉 /api 前缀，形如 /customers、/customers/xx/files） */
async function handleApi(method, p, q, body, res) {
  // 知识库：走真实路由处理器（适配 hono 的 c.req / c.json / c.body 形状）
  // 真实路由注册路径带 /api 前缀（如 /api/kb/config），这里补回去
  if (p.startsWith("/kb/")) {
    const h = kbRoutes.get(method + " /api" + p);
    if (!h) return json(res, 404, { ok: false, error: `未实现: ${method} /api${p}` });
    const c = {
      req: { query: (k) => q[k], json: async () => body },
      json: (obj, status = 200) => json(res, status, obj),
      body: (bytes, status = 200, headers = {}) => {
        const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || "");
        res.writeHead(status, { ...headers, "Content-Length": buf.length });
        res.end(buf);
      },
    };
    await h(c);
    return;
  }
  // 客户
  if (p === "/customers" && method === "GET") return json(res, 200, { ok: true, data: data.listCustomers({ keyword: q.keyword || "" }) });
  if (p === "/customers" && method === "POST") return json(res, 200, { ok: true, data: data.createCustomer(body) });

  let m = p.match(/^\/customers\/([^/]+)$/);
  if (m && method === "GET") {
    const c = data.getCustomer(m[1]);
    return c ? json(res, 200, { ok: true, data: c }) : json(res, 404, { ok: false, error: "客户不存在" });
  }
  if (m && method === "PUT") return json(res, 200, { ok: true, data: data.updateCustomer(m[1], body) });
  if (m && method === "DELETE") { data.deleteCustomer(m[1]); return json(res, 200, { ok: true }); }

  m = p.match(/^\/customers\/([^/]+)\/files$/);
  if (m && method === "GET") return json(res, 200, { ok: true, data: data.listCustomerFiles(m[1], { ext: q.ext || "", name: q.name || "" }) });
  if (m && method === "POST") return json(res, 200, { ok: true, data: data.addCustomerFile(m[1], body) });

  m = p.match(/^\/customers\/([^/]+)\/files\/batch$/);
  if (m && method === "POST") return json(res, 200, { ok: true, data: data.addCustomerFiles(m[1], body?.items) });

  m = p.match(/^\/customers\/([^/]+)\/files\/([^/]+)$/);
  if (m && method === "DELETE") { data.deleteCustomerFile(m[1], m[2]); return json(res, 200, { ok: true }); }

  m = p.match(/^\/customers\/([^/]+)\/notes$/);
  if (m && method === "GET") return json(res, 200, { ok: true, data: data.listCustomerNotes(m[1]) });
  if (m && method === "POST") return json(res, 200, { ok: true, data: data.createCustomerNote(m[1], body) });

  m = p.match(/^\/customers\/([^/]+)\/notes\/([^/]+)$/);
  if (m && method === "PUT") return json(res, 200, { ok: true, data: data.updateCustomerNote(m[1], m[2], body) });
  if (m && method === "DELETE") { data.deleteCustomerNote(m[1], m[2]); return json(res, 200, { ok: true }); }

  m = p.match(/^\/customers\/([^/]+)\/projects$/);
  if (m && method === "GET") return json(res, 200, { ok: true, data: data.listCustomerProjects(m[1]) });

  // 项目
  if (p === "/projects" && method === "GET") return json(res, 200, { ok: true, data: data.listProjects(undefined, q.keyword, q.status) });
  if (p === "/projects" && method === "POST") {
    const proj = data.createProject(body);
    if (Array.isArray(body.customerIds)) data.setProjectCustomers(proj.id, body.customerIds);
    return json(res, 200, { ok: true, data: proj });
  }

  m = p.match(/^\/projects\/([^/]+)\/customers$/);
  if (m && method === "GET") return json(res, 200, { ok: true, data: data.listProjectCustomers(m[1]) });
  if (m && method === "PUT") return json(res, 200, { ok: true, data: data.setProjectCustomers(m[1], body?.customerIds) });

  // 项目基础统计（轻量接口）
  m = p.match(/^\/projects\/([^/]+)\/stats$/);
  if (m && method === "GET") {
    const overview = data.getProjectOverview(m[1]);
    if (!overview) return json(res, 404, { ok: false, error: "项目不存在" });
    return json(res, 200, { ok: true, data: overview.stats });
  }

  // 导图预览聚合接口
  m = p.match(/^\/projects\/([^/]+)\/graph$/);
  if (m && method === "GET") {
    const graph = data.getProjectGraph(m[1]);
    if (!graph) return json(res, 404, { ok: false, error: "项目不存在" });
    return json(res, 200, { ok: true, data: graph });
  }

  // 任务：view=tree 任务树（任务 tab 数据接口）
  m = p.match(/^\/projects\/([^/]+)\/tasks$/);
  if (m && method === "GET") {
    if (q.view === "tree") {
      const tree = data.getProjectTaskTree(m[1]);
      if (!tree) return json(res, 404, { ok: false, error: "项目不存在" });
      return json(res, 200, { ok: true, data: tree });
    }
    return json(res, 200, { ok: true, data: data.listTasks(m[1], { status: q.status || "all", assignee: q.assignee || "", keyword: q.keyword || "", dateRange: q.dateRange || "" }) });
  }
  if (m && method === "POST") {
    const task = data.createTask(m[1], body);
    return json(res, 200, { ok: true, data: task });
  }

  // 备注列表（备注 tab 数据接口）
  m = p.match(/^\/projects\/([^/]+)\/notes$/);
  if (m && method === "GET") {
    const overview = data.getProjectOverview(m[1]);
    if (!overview) return json(res, 404, { ok: false, error: "项目不存在" });
    return json(res, 200, { ok: true, data: data.listNotes(m[1]) });
  }
  if (m && method === "POST") {
    const note = data.createNote(m[1], body);
    return json(res, 200, { ok: true, data: note });
  }

  // 项目详情（V3.6.0 瘦身：只给基础信息 + 客户，各分类数据由独立接口提供）
  m = p.match(/^\/projects\/([^/]+)$/);
  if (m && method === "GET") {
    const overview = data.getProjectOverview(m[1]);
    if (!overview) return json(res, 404, { ok: false, error: "项目不存在" });
    // 与真实路由一致：详情只返回项目基础信息 + 客户（stats 随详情带回，不再带各分支数据）
    const customers = data.listProjectCustomers(overview.id);
    return json(res, 200, { ok: true, data: { ...overview, customers, customerIds: customers.map((x) => x.id) } });
  }
  if (m && method === "PUT") {
    const proj = data.updateProject(m[1], body);
    if (Array.isArray(body.customerIds)) data.setProjectCustomers(m[1], body.customerIds);
    return json(res, 200, { ok: true, data: proj });
  }

  // 页面初始化依赖
  if (p === "/project-sets" && method === "GET") return json(res, 200, { ok: true, data: data.listProjectSetsWithCounts ? data.listProjectSetsWithCounts() : data.listProjectSets() });
  if (p === "/dicts/categories" && method === "GET") return json(res, 200, { ok: true, data: data.listDictCategories() });
  if (p === "/dicts/items" && method === "GET") return json(res, 200, { ok: true, data: q.categoryId ? data.listDictItems(q.categoryId) : [] });
  if (p === "/quick-tasks") return json(res, 200, { ok: true, data: data.listQuickTasks() });
  if (p === "/members") return json(res, 200, { ok: true, data: data.listMembers() });
  if (p === "/version") return json(res, 200, { ok: true, data: { version: "3.4.1-smoke", source: "smoke", loadedAt: new Date().toISOString() } });
  if (p === "/messages/unread-count") return json(res, 200, { ok: true, data: { unread: 0 } });
  if (p === "/settings/status-groups") return json(res, 200, { ok: true, data: { config: data.getProjectStatusGroups() } });

  // 打开文件在冒烟环境不可用，明确返回
  if (p.startsWith("/open-file") || p.startsWith("/open-folder")) return json(res, 200, { ok: false, error: "冒烟环境不执行系统动作" });

  json(res, 404, { ok: false, error: `未实现: ${method} /api${p}` });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  const p = decodeURIComponent(url.pathname);
  const method = req.method || "GET";
  const q = Object.fromEntries(url.searchParams);
  const body = method === "GET" || method === "DELETE" ? {} : await readBody(req);

  try {
    // App 入口页（必须在静态资源判断之前，否则 /ui/ 会被当成目录名而 404）
    if (p === `${PREFIX}/ui` || p === `${PREFIX}/ui/` || p === `${PREFIX}/ui/index.html`) {
      const html = fs.readFileSync(path.join(uiDir, "index.html"), "utf8");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(html);
    }
    // 静态资源
    if (p.startsWith(`${PREFIX}/ui/`)) {
      const rel = p.slice(`${PREFIX}/ui/`.length);
      const file = path.join(uiDir, rel);
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
      const ext = path.extname(file).slice(1);
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      return res.end(fs.readFileSync(file));
    }
    // 业务 API：前端模块统一带 api/ 前缀（http.get("api/xxx")），
    // 真实宿主把 /api/apps/<id>/routes/ 映射到后端根，所以这里要剥掉引导的 api/
    if (p.startsWith(`${PREFIX}/routes/`)) {
      let apiPath = p.slice(`${PREFIX}/routes`.length);
      if (apiPath.startsWith("/api/")) apiPath = apiPath.slice(4);
      else if (apiPath === "/api") apiPath = "/";
      return await handleApi(method, apiPath, q, body, res);
    }
    // 根路径重定向到 App UI，模拟宿主打开
    if (p === "/" || p === "/index.html") {
      res.writeHead(302, { Location: `${PREFIX}/ui/` });
      return res.end();
    }
    json(res, 404, { ok: false, error: `未匹配: ${method} ${p}` });
  } catch (e) {
    json(res, 400, { ok: false, error: e.message });
  }
});

server.listen(port, () => {
  console.log(`[smoke] http://127.0.0.1:${port}${PREFIX}/ui/`);
  console.log(`[smoke] api = ${PREFIX}/routes/`);
  console.log(`[smoke] dataDir=${dataDir}`);
});
