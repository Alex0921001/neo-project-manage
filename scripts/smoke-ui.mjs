/**
 * UI 冒烟测试：真实构建产物 + 真实数据层 + 无头浏览器
 *
 * 与单元测试的区别：单测只验证函数行为，构建产物白屏、组件引用错、接口路径错这类问题
 * 单测一律发现不了。本项目已实际踩过「测试全绿但页面白屏」的坑，所以保留这层。
 *
 * 覆盖：客户管理全链路（列表 / 新建 / 查找 / 文件弹窗 / 备注便利贴 / 项目时间轴 / 项目表单客户字段）
 *
 * 前置：需先构建（npm run build:v2），产物在 dist/neo-project-manage-v2/ui
 * 依赖：agent-browser（无则跳过并退出码 0，不阻塞普通开发）
 * 用法：npm run smoke
 */
import { spawn } from "node:child_process";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const UI_DIR = path.join(ROOT, "dist", "neo-project-manage-v2", "ui");
const APP_ID = "neo-project-manage-v2";
const PREFIX = `/api/apps/${APP_ID}`;
const PORT = Number(process.env.SMOKE_PORT || 5199);
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "neo-pm-smoke-"));
const B = "npx --yes agent-browser";

// ===== 前置检查 =====
if (!fs.existsSync(path.join(UI_DIR, "index.html"))) {
  console.error("[smoke] 缺少构建产物，请先运行：npm run build:v2");
  process.exit(1);
}
function hasAgentBrowser() {
  try {
    execSync(`${B} --version`, { stdio: "ignore", timeout: 120000 });
    return true;
  } catch {
    return false;
  }
}
if (!hasAgentBrowser()) {
  console.warn("[smoke] 未检测到 agent-browser，跳过 UI 冒烟（不影响单测与构建）");
  console.warn("[smoke] 安装：npm i -g agent-browser && agent-browser install");
  process.exit(0);
}

const results = [];
function check(label, pass, detail = "") {
  results.push({ label, pass, detail: String(detail).slice(0, 180) });
  console.log(`${pass ? "✔" : "✘"} ${label}${detail ? "  → " + String(detail).slice(0, 160) : ""}`);
}

// ===== 无头浏览器封装 =====
const sh = (cmd) => {
  try {
    return execSync(cmd, { encoding: "utf8", maxBuffer: 20 * 1024 * 1024, timeout: 120000 }).trim();
  } catch (e) {
    return "EXEC_ERR:" + String(e.message).slice(0, 200);
  }
};
const evRaw = (js) => sh(`${B} eval -b "${Buffer.from(js, "utf8").toString("base64")}"`);
const ev = (js) => evRaw(js).split("\n").filter((l) => !l.startsWith("[agent-browser]")).join("\n").trim();
const wait = (ms) => sh(`${B} wait ${ms}`);
const shot = (name) => {
  const p = path.join(os.tmpdir(), `neo-pm-smoke-${name}.png`);
  sh(`${B} screenshot "${p.replace(/\\/g, "/")}"`);
  return p;
};

/**
 * agent-browser eval 的返回是「JSON 字符串再包一层引号」，形如 "{\"a\":1}"。
 * 反复 parse 直到拿到对象，避免调用方各自猜测层数（这里踩过坑）。
 */
function json(s) {
  let v = s;
  for (let i = 0; i < 4 && typeof v === "string"; i++) {
    try { v = JSON.parse(v.trim()); } catch { break; }
  }
  return v && typeof v === "object" ? v : null;
}
/** eval 返回的字符串同样多一层引号，比较前要先脱壳 */
function str(s) {
  let v = s;
  for (let i = 0; i < 3 && typeof v === "string"; i++) {
    try { const n = JSON.parse(v.trim()); if (typeof n !== "string") break; v = n; } catch { break; }
  }
  return typeof v === "string" ? v : "";
}

const clickExact = (text) => ev(`(() => {
  const b = [...document.querySelectorAll('button')].find(x => x.offsetParent !== null && x.textContent.trim() === ${JSON.stringify(text)});
  if (!b) return 'not-found';
  b.click(); return 'clicked';
})()`);
const fillPh = (ph, val) => ev(`(() => {
  const el = [...document.querySelectorAll('input,textarea')].find(i => i.placeholder && i.placeholder.includes(${JSON.stringify(ph)}) && i.offsetParent !== null);
  if (!el) return 'not-found';
  const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(val)});
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return 'ok';
})()`);
const esc = () => { sh(`${B} press Escape`); wait(700); };

// ===== 启动冒烟服务 =====
const server = spawn(process.execPath, [path.join(ROOT, "scripts", "smoke-server.mjs")], {
  env: { ...process.env, SMOKE_DATA_DIR: dataDir, SMOKE_PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverReady = false;
server.stdout.on("data", (d) => { if (String(d).includes("[smoke]")) serverReady = true; });
await new Promise((resolve) => {
  const t = setInterval(() => { if (serverReady) { clearInterval(t); resolve(); } }, 200);
  setTimeout(() => { clearInterval(t); resolve(); }, 8000);
});

function stopAll() {
  try { sh(`${B} close`); } catch { /* ignore */ }
  try { server.kill(); } catch { /* ignore */ }
  // SQLite 文件可能仍被占用，清理失败不影响结果
  setTimeout(() => { try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ } }, 500);
}
process.on("exit", stopAll);

const UI = `http://127.0.0.1:${PORT}${PREFIX}/ui/`;
const API = `http://127.0.0.1:${PORT}${PREFIX}/routes/api`;

try {
  // 保证从干净数据开始
  try {
    const list = await fetchJson(`${API}/customers`);
    for (const c of list?.data || []) await fetchJson(`${API}/customers/${c.id}`, "DELETE");
  } catch { /* 清库失败不阻断 */ }

  sh(`${B} open "${UI}"`);
  wait(3000);
  check("页面加载", ev(`!!document.querySelector('.home-wrap')`) === "true");

  // ===== 客户列表 =====
  ev(`(() => { const t=[...document.querySelectorAll('.set-tab')].find(x=>x.textContent.includes('客户管理')); if(t) t.click(); return true; })()`);
  wait(1200);
  check("切到客户管理 tab", ev(`!!document.querySelector('.customer-page')`) === "true");

  const tb = json(ev(`JSON.stringify({
    newBtn: document.querySelector('.customer-page .btn-primary')?.textContent.trim(),
    hasSearch: !!document.querySelector('.customer-page .search-input'),
    cols: [...document.querySelectorAll('.cust-table thead th')].map(t => t.textContent.trim()),
  })`));
  check("工具栏：左新建 / 右查找", tb?.newBtn === "新建客户" && tb?.hasSearch === true, `button=${tb?.newBtn} search=${tb?.hasSearch}`);
  check("表头五字段", JSON.stringify(tb?.cols) === JSON.stringify(["客户名称", "英文名称", "客户行业", "统计信息", "操作"]), tb?.cols?.join("/"));

  // ===== 新建客户 =====
  clickExact("新建客户");
  wait(900);
  const f1 = str(await fillPh("必填，最多 50 字", "冒烟客户甲"));
  check("新建弹窗可填写", f1 === "ok", f1);
  ev(`(() => {
    const list = [...document.querySelectorAll('input')].filter(i => i.placeholder === '可选' && i.offsetParent !== null);
    const set = (el,v)=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));};
    if (list[0]) set(list[0], 'SmokeA');
    if (list[1]) set(list[1], '制造业');
    return true;
  })()`);
  clickExact("创建");
  wait(2200);

  const tbl = json(ev(`JSON.stringify({
    rows: document.querySelectorAll('.cust-table tbody tr').length,
    text: document.querySelector('.cust-table tbody')?.innerText || '',
    chips: document.querySelectorAll('.stat-chip').length,
    chipText: [...document.querySelectorAll('.stat-chip')].map(c=>c.textContent.trim()).join(' | '),
  })`));
  check("客户写入表格", tbl?.rows >= 1 && tbl?.text.includes("冒烟客户甲"), `${tbl?.rows} 行`);
  check("统计芯片 3 个", tbl?.chips === 3, tbl?.chipText);
  shot("list");

  // ===== 查找过滤 =====
  await fillPh("查找客户名称", "绝不存在的客户");
  wait(700);
  check("查找过滤出空态", ev(`(document.querySelector('.cust-empty')?.innerText||'').includes('没有匹配')`) === "true");
  await fillPh("查找客户名称", "");
  wait(700);
  check("清空查找恢复列表", ev(`document.querySelectorAll('.cust-table tbody tr').length >= 1`) === "true");

  // ===== 文件弹窗 =====
  ev(`document.querySelectorAll('.stat-chip')[0].click()`);
  wait(1500);
  const fm = json(ev(`JSON.stringify({
    body: !!document.querySelector('.cf-body'),
    cols: [...document.querySelectorAll('.cf-table thead th')].map(t=>t.textContent.trim()),
    extSelect: !!document.querySelector('.cf-ext'),
    nameInput: !!document.querySelector('.cf-search input'),
  })`));
  check("文件弹窗打开", fm?.body === true);
  check("文件表头五列", JSON.stringify(fm?.cols) === JSON.stringify(["文件名", "文件类型", "文件大小", "文件存放位置", "操作"]), fm?.cols?.join("/"));
  check("文件工具栏（类型下拉 + 名称筛选）", fm?.extSelect === true && fm?.nameInput === true);
  shot("files");
  esc();

  // ===== 备注弹窗（便利贴） =====
  ev(`document.querySelectorAll('.stat-chip')[1].click()`);
  wait(1500);
  const nm = json(ev(`JSON.stringify({
    wall: !!document.querySelector('.cn-wall'),
    input: !!document.querySelector('.cn-input'),
    submit: !!document.querySelector('.cn-submit'),
  })`));
  check("备注弹窗打开", nm?.wall === true && nm?.input === true && nm?.submit === true);

  const NOTE = "第一行\n  缩进第二行\n\n第三行  ";
  const nf = str(await fillPh("写点什么", NOTE));
  check("备注输入可填（含换行空格）", nf === "ok", nf);
  clickExact("添加");
  wait(2200);

  const rd = json(ev(`JSON.stringify((() => {
    const c = document.querySelector('.cn-content');
    if (!c) return { found: false };
    const cs = getComputedStyle(c);
    return {
      found: true,
      whiteSpace: cs.whiteSpace,
      raw: c.textContent,
      hasNewline: c.textContent.includes('\\n'),
      hasIndent: c.textContent.includes('  缩进'),
      hasTrailing: c.textContent.endsWith('  '),
      time: !!document.querySelector('.cn-time'),
      delBtn: !!document.querySelector('.cn-del'),
    };
  })())`));
  check("便利贴已渲染", rd?.found === true, rd?.raw?.replace(/\n/g, "⏎"));
  check("white-space = pre-wrap", rd?.whiteSpace === "pre-wrap", rd?.whiteSpace);
  check("换行未被吞", rd?.hasNewline === true);
  check("连续空格与结尾空格未被吞", rd?.hasIndent === true && rd?.hasTrailing === true);
  check("便利贴右上角有时间和删除", rd?.time === true && rd?.delBtn === true);
  shot("notes");
  esc();

  const chipAfter = ev(`[...document.querySelectorAll('.stat-chip')].map(c=>c.textContent.replace(/\\s+/g,'')).join('|')`);
  check("表格备注计数已回写", chipAfter.includes("备注1"), chipAfter);

  // ===== 项目时间轴弹窗 =====
  ev(`document.querySelectorAll('.stat-chip')[2].click()`);
  wait(1500);
  check("项目弹窗打开", ev(`!!document.querySelector('.cp-body')`) === "true");
  shot("projects");
  esc();

  // ===== 项目表单客户字段 =====
  ev(`(() => { const t=[...document.querySelectorAll('.set-tab')].find(x=>x.textContent.includes('全部项目')); if(t) t.click(); return true; })()`);
  wait(1800);
  clickExact("新建项目");
  wait(1500);
  const pfo = json(ev(`JSON.stringify({ labels: [...document.querySelectorAll('.el-form-item__label')].map(e=>e.textContent.trim()) })`));
  check("项目表单含「项目客户」字段", Array.isArray(pfo?.labels) && pfo.labels.includes("项目客户"), pfo?.labels?.join("/")?.slice(0, 100));
  shot("project-form");
} finally {
  // ===== 汇总 =====
  const failed = results.filter((r) => !r.pass);
  console.log("\n=============== 冒烟汇总 ===============");
  console.log(`共 ${results.length} 项，通过 ${results.length - failed.length}，失败 ${failed.length}`);
  failed.forEach((f) => console.log(`  ✘ ${f.label} → ${f.detail}`));
  stopAll();
  process.exit(failed.length ? 1 : 0);
}

/** 简易 JSON 请求（用于清库） */
async function fetchJson(url, method = "GET") {
  return new Promise((resolve) => {
    const req = http.request(url, { method }, (res) => {
      let raw = "";
      res.on("data", (c) => { raw += c; });
      res.on("end", () => { try { resolve(JSON.parse(raw)); } catch { resolve(null); } });
    });
    req.on("error", () => resolve(null));
    req.end();
  });
}
