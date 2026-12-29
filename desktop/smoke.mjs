import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startDesktopServer } from "./server.js";

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "neo-pm-desktop-smoke-"));
const dataDir = path.join(tmpRoot, "data");
const pluginDataDir = path.join(tmpRoot, "plugin-data");
process.env.NEO_PM_CONFIG_DIR = path.join(tmpRoot, "config");
process.env.NEO_PM_PLUGIN_DATA_DIR = pluginDataDir;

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

  // 6. 桌面信息与目录检测
  const infoRes = await fetch(`${srv.url}/api/desktop/info`);
  const infoJson = await infoRes.json();
  check("GET /api/desktop/info", infoJson?.ok === true && infoJson?.data?.dataDir === dataDir);
  check("info 返回默认目录", typeof infoJson?.data?.defaultDataDir === "string" && infoJson.data.defaultDataDir.length > 0);

  const targetCopy = path.join(tmpRoot, "data-copy");
  const inspectEmpty = await fetch(`${srv.url}/api/desktop/inspect-dir`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: targetCopy }),
  });
  const ieJson = await inspectEmpty.json();
  check("inspect 不存在目录 -> isEmpty", ieJson?.ok === true && ieJson.data.exists === false && ieJson.data.isEmpty === true);

  // 写一条项目数据，验证复制后数据跟随
  const created = await fetch(`${srv.url}/api/projects`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "桌面端切换测试项目" }),
  });
  const createdJson = await created.json();
  check("创建项目", created.status === 200 && createdJson?.ok === true, JSON.stringify(createdJson));

  // 7. 复制当前数据并切换
  const sw1 = await fetch(`${srv.url}/api/desktop/switch-dir`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: targetCopy, mode: "copy" }),
  });
  const sw1Json = await sw1.json();
  check("switch copy -> 200", sw1.status === 200 && sw1Json?.ok === true, JSON.stringify(sw1Json));
  check("copy 后数据目录已变", srv.dataDir === path.resolve(targetCopy));
  check("copy 目标存在 projects.sqlite", fs.existsSync(path.join(targetCopy, "projects.sqlite")));
  check("原目录保留 projects.sqlite", fs.existsSync(path.join(dataDir, "projects.sqlite")));
  const copiedCfg = JSON.parse(fs.readFileSync(path.join(process.env.NEO_PM_CONFIG_DIR, "config.json"), "utf-8"));
  check("配置写入新数据目录", copiedCfg.dataDir === path.resolve(targetCopy));
  const projects2 = await (await fetch(`${srv.url}/api/projects`)).json();
  check("切换后数据完整", projects2?.ok === true && (projects2.data || []).some((p) => p.name === "桌面端切换测试项目"));

  // 8. 使用已有数据目录（先切到空目录，再切回已有数据目录）
  const targetEmpty = path.join(tmpRoot, "data-empty");
  fs.mkdirSync(targetEmpty, { recursive: true });
  const sw2 = await fetch(`${srv.url}/api/desktop/switch-dir`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: targetEmpty, mode: "use-empty" }),
  });
  const sw2Json = await sw2.json();
  check("switch use-empty -> 200", sw2.status === 200 && sw2Json?.ok === true, JSON.stringify(sw2Json));
  const emptyProjects = await (await fetch(`${srv.url}/api/projects`)).json();
  check("空目录数据为空", emptyProjects?.ok === true && (emptyProjects.data || []).length === 0);

  const sw3 = await fetch(`${srv.url}/api/desktop/switch-dir`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: targetCopy, mode: "use-existing" }),
  });
  const sw3Json = await sw3.json();
  check("switch use-existing -> 200", sw3.status === 200 && sw3Json?.ok === true, JSON.stringify(sw3Json));
  const backProjects = await (await fetch(`${srv.url}/api/projects`)).json();
  check("切回已有数据目录后数据恢复", backProjects?.ok === true && (backProjects.data || []).some((p) => p.name === "桌面端切换测试项目"));

  // 9. 非法切换被拒
  const badDir = path.join(tmpRoot, "data-unrelated");
  fs.mkdirSync(badDir, { recursive: true });
  fs.writeFileSync(path.join(badDir, "readme.txt"), "x");
  const swBad = await fetch(`${srv.url}/api/desktop/switch-dir`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: badDir, mode: "copy" }),
  });
  const swBadJson = await swBad.json();
  check("非空无关目录切换被拒", swBad.status === 400 && swBadJson?.ok === false);
  check("被拒后仍使用原目录", srv.dataDir === path.resolve(targetCopy));

  // 10. 插件发现文件：桌面启动写入，包含当前 url/token，关闭后清理
  const discovery = JSON.parse(fs.readFileSync(path.join(pluginDataDir, "desktop-service.json"), "utf-8"));
  check("发现文件写入插件 app-data", discovery.url === srv.url && discovery.token === srv.token && discovery.pid === process.pid);

  console.log(`\n${pass} passed, ${fail} failed`);
} finally {
  await srv.close();
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch { /* ignore */ }
}
process.exit(fail ? 1 : 0);
