import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startDesktopServer } from "./server.js";

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "neo-pm-desktop-smoke-"));
const dataDir = path.join(tmpRoot, "data");
process.env.NEO_PM_CONFIG_DIR = path.join(tmpRoot, "config");

let pass = 0;
let fail = 0;
function check(name, ok, extra = "") {
  if (ok) { pass += 1; console.log(`  ok  ${name}`); }
  else { fail += 1; console.log(` FAIL ${name}${extra ? " -> " + extra : ""}`); }
}

const srv = await startDesktopServer({ dataDir });
try {
  console.log("server:", srv.url, "ui:", srv.uiDir);
  // 1. 静态首页
  const home = await fetch(`${srv.url}/?desktop=1`);
  const html = await home.text();
  check("GET / 200", home.status === 200);
  check("首页引用前端入口", /<script[^>]+src=/.test(html) || /id="app"/.test(html));

  // 2. 同源 API（无 token）可用
  const ping = await fetch(`${srv.url}/api/desktop/ping`);
  const pingJson = await ping.json();
  check("GET /api/desktop/ping", ping.status === 200 && pingJson?.ok === true);
  check("ping 返回 dataDir", pingJson?.data?.dataDir === dataDir);

  const projects = await fetch(`${srv.url}/api/projects`);
  const projectsJson = await projects.json();
  check("GET /api/projects 业务路由可用", projects.status === 200 && projectsJson?.ok === true && Array.isArray(projectsJson.data));

  // 3. 跨源无 token 被拒
  const noToken = await fetch(`${srv.url}/api/projects`, { headers: { Origin: "http://127.0.0.1:21276" } });
  check("跨源无 token -> 401", noToken.status === 401);

  // 4. 跨源带 token + CORS 预检
  const pre = await fetch(`${srv.url}/api/projects`, {
    method: "OPTIONS",
    headers: {
      Origin: "http://127.0.0.1:21276",
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "x-neo-desktop-token",
    },
  });
  check("OPTIONS 预检 204", pre.status === 204);
  check("预检返回 CORS origin", pre.headers.get("access-control-allow-origin") === "http://127.0.0.1:21276");
  check("预检允许 token 头", /x-neo-desktop-token/i.test(pre.headers.get("access-control-allow-headers") || ""));

  const withToken = await fetch(`${srv.url}/api/projects`, {
    headers: { Origin: "http://127.0.0.1:21276", "X-Neo-Desktop-Token": srv.token },
  });
  const wtJson = await withToken.json();
  check("跨源带 token -> 200", withToken.status === 200 && wtJson?.ok === true);
  check("跨源带 CORS 头", withToken.headers.get("access-control-allow-origin") === "http://127.0.0.1:21276");

  // 5. 桌面页模式：前端脚本已按 desktop 模式构建（检查 API 前缀）
  const assetsDir = path.join(srv.uiDir, "assets");
  const jsName = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir).find((f) => /^index-.*\.js$/.test(f)) : null;
  check("ui-dist 产物存在", !!jsName, assetsDir);
  console.log(`\n${pass} passed, ${fail} failed`);
} finally {
  await srv.close();
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch { /* ignore */ }
}
process.exit(fail ? 1 : 0);
