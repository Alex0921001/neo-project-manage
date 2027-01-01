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

  // ===== 造数据：项目集 + 两个项目（甲已关联本客户，乙未关联） =====
  let custList = await fetchJson(`${API}/customers`);
  let custId = custList?.data?.[0]?.id;
  // 刚创建完可能碰到写入与读取的短窗口：没拿到就重试几次
  for (let i = 0; !custId && i < 5; i++) {
    await new Promise((r) => setTimeout(r, 500));
    custList = await fetchJson(`${API}/customers`);
    custId = custList?.data?.[0]?.id;
  }
  const setR = await fetchJson(`${API}/dicts/items`, "POST", { categoryId: "project_set", name: "冒烟集", value: "smoke-set" });
  const setId = setR?.data?.id;
  const pA = await fetchJson(`${API}/projects`, "POST", { name: "冒烟项目甲", description: "<p>描述甲</p>", planStart: "2026-01-01", planEnd: "2026-03-01", status: "进行中", projectSetId: setId });
  const pB = await fetchJson(`${API}/projects`, "POST", { name: "冒烟项目乙", description: "", planStart: "2026-02-01", planEnd: "2026-04-01", status: "待开始" });
  if (custId && pA?.data?.id) await fetchJson(`${API}/projects/${pA.data.id}/customers`, "PUT", { customerIds: [custId] });
  check("造数据：项目集与两个项目", !!(custId && setId && pA?.data?.id && pB?.data?.id), `cust=${custId} raw=${JSON.stringify(custList).slice(0, 140)} set=${setId} A=${pA?.data?.id} B=${pB?.data?.id}`);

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

  // 登记文件：stub 宿主 pick-file 两步接口（跳开系统弹窗），验证登记后表格出现登记路径
  ev(`(() => {
    window.__origFetch = window.fetch;
    window.fetch = async (url, opts) => {
      const u = String(url);
      if (u.includes('pick-file/start')) {
        return new Response(JSON.stringify({ ok: true, id: 'smoke00000000' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (u.includes('pick-file/result')) {
        return new Response(JSON.stringify({ ok: true, paths: ['C:/tmp/冒烟登记文件.pdf'] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (u.includes('pick-file')) {
        return new Response(JSON.stringify({ ok: true, paths: ['C:/tmp/冒烟登记文件.pdf'] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return window.__origFetch(url, opts);
    };
    return true;
  })()`);
  ev(`document.querySelector('.cf-btn.primary')?.click()`);
  wait(2600);
  const fr = json(ev(`JSON.stringify((() => {
    const tr = [...document.querySelectorAll('.cf-table tbody tr')].find(r => r.textContent.includes('冒烟登记文件'));
    return { found: !!tr, path: tr ? (tr.querySelector('.c-path')?.textContent.trim() || '') : '' };
  })())`));
  check("登记文件：表格出现登记路径", fr?.found === true && fr?.path === "C:/tmp/冒烟登记文件.pdf", JSON.stringify(fr));
  ev(`(() => { if (window.__origFetch) window.fetch = window.__origFetch; return true; })()`);
  shot("files");
  esc();

  // ===== 备注弹窗（便利贴 + 富文本编辑器） =====
  ev(`document.querySelectorAll('.stat-chip')[1].click()`);
  wait(1500);
  const nm = json(ev(`JSON.stringify({
    wall: !!document.querySelector('.cn-wall'),
    editor: !!document.querySelector('.cn-composer .ProseMirror'),
    submitBtn: !!document.querySelector('.cn-submit'),
  })`));
  check("备注弹窗打开（富文本编辑器 + 无添加按钮）", nm?.wall === true && nm?.editor === true && nm?.submitBtn === false, JSON.stringify(nm));

  // 输入内容：execCommand 触发 ProseMirror 状态更新（测试环境无真实键盘）
  const typed = json(ev(`(() => {
    const pm = document.querySelector('.cn-composer .ProseMirror');
    if (!pm) return JSON.stringify({ ok: false });
    pm.focus();
    const ok = document.execCommand('insertText', false, '第一行\\n  缩进第二行');
    return JSON.stringify({ ok, html: pm.innerHTML.slice(0, 90) });
  })()`));
  check("富文本输入框可输入（含换行）", typed?.ok === true, typed?.html);
  wait(400);

  // Ctrl+Enter 提交（按设计无提交按钮）
  ev(`(() => {
    const pm = document.querySelector('.cn-composer .ProseMirror');
    pm?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
    return true;
  })()`);
  wait(2200);

  const rd = json(ev(`JSON.stringify((() => {
    const c = document.querySelector('.cn-content');
    if (!c) return { found: false };
    return {
      found: true,
      hasRich: c.classList.contains('rich-view'),
      raw: c.textContent,
      hasIndent: c.textContent.includes('缩进第二行'),
      time: !!document.querySelector('.cn-time'),
      delBtn: !!document.querySelector('.cn-del'),
      imgButtonEnabled: !document.querySelector('.cn-composer .rich-btn.disabled'),
      editorBack: !!document.querySelector('.cn-composer .ProseMirror'),
    };
  })())`));
  check("便利贴已渲染（富文本 HTML）", rd?.found === true && rd?.hasRich === true, rd?.raw);
  check("回车换行未被吞", rd?.hasIndent === true);
  check("便利贴右上角有时间和删除", rd?.time === true && rd?.delBtn === true);
  check("富文本工具栏可插图（图片按钮可用）", rd?.imgButtonEnabled === true);
  check("提交后输入区仍在", rd?.editorBack === true);

  // 单击便利贴内容不进入编辑（改为右上角铅笔按钮触发）
  ev(`document.querySelector('.cn-content')?.click()`);
  wait(500);
  check("单击便利贴内容不进入编辑", ev(`!!document.querySelector('.cn-content') && !document.querySelector('.cn-edit')`) === "true");

  // 铅笔按钮在删除按钮左侧，点铅笔进入编辑
  const ops = json(ev(`JSON.stringify((() => {
    const btns = [...document.querySelectorAll('.cn-ops .cn-op')];
    const edit = btns.find((b) => b.title === '编辑备注');
    const del = btns.find((b) => b.title === '删除备注');
    if (!edit || !del) return { edit: !!edit, del: !!del };
    const er = edit.getBoundingClientRect();
    const dr = del.getBoundingClientRect();
    return { edit: true, del: true, editLeftOfDel: Math.round(er.left) < Math.round(dr.left), sameRow: Math.abs(er.top - dr.top) < 2 };
  })())`));
  check("铅笔按钮在删除按钮左侧", ops?.edit === true && ops?.del === true && ops.editLeftOfDel === true && ops.sameRow === true, JSON.stringify(ops));
  ev(`[...document.querySelectorAll('.cn-ops .cn-op')].find((b) => b.title === '编辑备注')?.click()`);
  wait(900);
  const editOn = json(ev(`JSON.stringify({ editing: !!document.querySelector('.cn-edit .ProseMirror'), saveBtn: !!document.querySelector('.cn-edit .cn-mini.primary') })`));
  check("点铅笔按钮进入编辑态", editOn?.editing === true && editOn?.saveBtn === true, JSON.stringify(editOn));
  ev(`document.querySelector('.cn-edit .cn-mini')?.click()`);
  wait(500);
  check("取消编辑回到展示态", ev(`!!document.querySelector('.cn-content') && !document.querySelector('.cn-edit')`) === "true");

  // 输入区：有拖动手柄、默认矮、展示区更大；拖动可调高；双击恢复默认
  const split = json(ev(`JSON.stringify((() => {
    const sp = document.querySelector('.cn-splitter');
    const box = document.querySelector('.cn-composer');
    const wall = document.querySelector('.cn-wall');
    return {
      hasSplitter: !!sp,
      composerH: box ? Math.round(box.getBoundingClientRect().height) : 0,
      wallH: wall ? Math.round(wall.getBoundingClientRect().height) : 0,
    };
  })())`));
  check("输入区有拖动手柄", split?.hasSplitter === true, JSON.stringify(split));
  check("展示区高度大于输入区", split?.wallH > split?.composerH, JSON.stringify(split));
  // 拖动：pointerdown 后 pointermove 上拖 60px，等 Vue 更新后量高度（不能同一 tick 量）
  ev(`(() => {
    const sp = document.querySelector('.cn-splitter');
    if (!sp) return false;
    window.__cnBefore = document.querySelector('.cn-composer').getBoundingClientRect().height;
    const y = sp.getBoundingClientRect().top + 6;
    window.__cnY = y;
    sp.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientY: y, button: 0 }));
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientY: y - 60 }));
    return true;
  })()`);
  wait(500);
  ev(`window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientY: window.__cnY - 60 }))`);
  wait(300);
  const drag = json(ev(`JSON.stringify({ ok: true, before: Math.round(window.__cnBefore || 0), after: Math.round(document.querySelector('.cn-composer')?.getBoundingClientRect().height || 0) })`));
  check("拖动分割线上拖可加高输入区", drag?.ok === true && drag.after - drag.before >= 50, JSON.stringify(drag));
  // 双击恢复默认，避免把拖高的值留给下次调试
  ev(`document.querySelector('.cn-splitter')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
  wait(400);
  shot("notes");
  esc();

  const chipAfter = ev(`[...document.querySelectorAll('.stat-chip')].map(c=>c.textContent.replace(/\\s+/g,'')).join('|')`);
  check("表格备注计数已回写", chipAfter.includes("备注1"), chipAfter);

  // ===== 项目时间轴弹窗 =====
  ev(`document.querySelectorAll('.stat-chip')[2].click()`);
  wait(1500);
  check("项目弹窗打开", ev(`!!document.querySelector('.cp-body')`) === "true");
  const tl = json(ev(`JSON.stringify({
    cards: document.querySelectorAll('.cp-card').length,
    setName: document.querySelector('.cp-card .cp-set')?.textContent.trim() || '',
    manageBtn: document.querySelector('.cp-manage-btn')?.textContent.trim() || '',
  })`));
  check("时间轴只列已关联项目（1 个）", tl?.cards === 1, JSON.stringify(tl));
  check("卡片右上角显示项目集名称", tl?.setName === "冒烟集", tl?.setName);
  check("时间轴页有管理项目按钮", tl?.manageBtn === "管理项目", tl?.manageBtn);

  clickExact("管理项目");
  wait(1500);
  const cm = json(ev(`JSON.stringify((() => {
    const rows = [...document.querySelectorAll('.cm-table tbody tr')];
    return {
      body: !!document.querySelector('.cm-body'),
      titles: [...document.querySelectorAll('.float-panel-title')].map(t => t.textContent.trim()),
      cols: [...document.querySelectorAll('.cm-table thead th')].map(t => t.textContent.trim()),
      rows: rows.length,
      checked: rows.filter(r => r.classList.contains('checked')).map(r => r.querySelector('.c-name')?.textContent.trim()),
      search: !!document.querySelector('.cm-search input'),
      selects: document.querySelectorAll('.cm-select').length,
      countText: document.querySelector('.cm-count')?.textContent.trim() || '',
    };
  })())`));
  check("管理项目弹窗打开", cm?.body === true && (cm?.titles || []).some(t => t.includes("管理项目")), JSON.stringify(cm?.titles));
  check("管理列表六列（复选框+名称+起止+状态+项目集+描述）", JSON.stringify(cm?.cols) === JSON.stringify(["", "项目名称", "开始时间 ~ 结束时间", "项目状态", "项目集", "项目描述"]), (cm?.cols || []).join("/"));
  check("管理列表列出全部项目（2 个）", cm?.rows === 2, cm?.rows);
  check("已关联项目默认被勾选", JSON.stringify(cm?.checked) === JSON.stringify(["冒烟项目甲"]), JSON.stringify(cm?.checked));
  check("管理弹窗有搜索框与两个筛选下拉", cm?.search === true && cm?.selects === 2, JSON.stringify({ search: cm?.search, selects: cm?.selects }));
  check("已选计数正确", cm?.countText === "已选 1 / 共 2 个项目", cm?.countText);

  // 两个筛选下拉是原生 select（不依赖 EP popper，弹窗内不被遮）：按状态筛选可生效
  const selInfo = json(ev(`JSON.stringify((() => {
    const sels = [...document.querySelectorAll('.cm-select')];
    return { tags: sels.map(s => s.tagName), opts: sels.map(s => s.options.length) };
  })())`));
  check("筛选下拉为原生 select", Array.isArray(selInfo?.tags) && selInfo.tags.every(t => t === "SELECT") && selInfo.tags.length === 2, JSON.stringify(selInfo));
  ev(`(() => {
    const el = document.querySelectorAll('.cm-select')[1];
    if (!el) return false;
    el.value = '进行中';
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  wait(500);
  const byStatus = json(ev(`JSON.stringify([...document.querySelectorAll('.cm-table tbody tr')].map(r => r.querySelector('.c-name')?.textContent.trim()))`));
  check("状态筛选生效（进行中 → 冒烟项目甲）", JSON.stringify(byStatus) === JSON.stringify(["冒烟项目甲"]), JSON.stringify(byStatus));
  ev(`(() => {
    const el = document.querySelectorAll('.cm-select')[1];
    if (!el) return false;
    el.value = '';
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  wait(400);

  // 按名称搜索过滤
  ev(`(() => {
    const el = document.querySelector('.cm-search input');
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, '乙');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  wait(500);
  check("按项目名称搜索生效", ev(`document.querySelectorAll('.cm-table tbody tr').length`) === "1");
  ev(`(() => {
    const el = document.querySelector('.cm-search input');
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, '');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  wait(500);

  // 勾上「冒烟项目乙」后保存
  ev(`(() => {
    const tr = [...document.querySelectorAll('.cm-table tbody tr')].find(r => r.textContent.includes('冒烟项目乙'));
    tr?.querySelector('input[type=checkbox]')?.click();
    return true;
  })()`);
  wait(400);
  const cm2 = json(ev(`JSON.stringify([...document.querySelectorAll('.cm-table tbody tr.checked')].map(r => r.querySelector('.c-name')?.textContent.trim()))`));
  check("勾选后两个项目都被选中", Array.isArray(cm2) && cm2.includes("冒烟项目甲") && cm2.includes("冒烟项目乙"), JSON.stringify(cm2));
  clickExact("保存");
  wait(2200);
  const tl2 = json(ev(`JSON.stringify({
    manageClosed: !document.querySelector('.cm-body'),
    cards: document.querySelectorAll('.cp-card').length,
    names: [...document.querySelectorAll('.cp-card .cp-name')].map(e => e.textContent.trim()),
  })`));
  check("保存后弹窗关闭、时间轴新增关联项目", tl2?.manageClosed === true && tl2?.cards === 2, JSON.stringify(tl2));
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
  esc();
  wait(600);

  // ===== 状态分组配置：排序下拉与纵向锁定 =====
  ev(`(() => { const b = document.querySelector('.header-gear'); if (b) b.click(); return !!b; })()`);
  wait(1200);
  const sg = json(ev(`JSON.stringify((() => { const sels = [...document.querySelectorAll('.sg-sort')]; return { count: sels.length, opts: sels[0] ? [...sels[0].options].map(o => o.textContent.trim()) : [] }; })())`));
  check("分组配置每行含排序下拉", (sg?.count || 0) >= 5, JSON.stringify(sg?.count));
  check("排序选项七个齐全", JSON.stringify(sg?.opts) === JSON.stringify(["默认排序", "开始时间升序", "开始时间降序", "项目名称升序", "项目名称降序", "完成进度升序", "完成进度降序"]), JSON.stringify(sg?.opts));
  ev(`(() => { const s = document.querySelector('.sg-sort'); if (!s) return false; s.value = 'nameAsc'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  wait(700);
  const synced = json(ev(`JSON.stringify([...document.querySelectorAll('.sg-sort')].map(s => s.value))`));
  check("排序改动同步到所有行", Array.isArray(synced) && synced.length >= 5 && synced.every(v => v === "nameAsc"), JSON.stringify(synced));
  shot("status-sort");
  ev(`(() => { const s = document.querySelector('.sg-sort'); if (!s) return false; s.value = 'default'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  wait(800);
  esc();
  wait(400);

  // ===== 知识库（V3.5.0） =====
  // 1) 未配置：空态显示「添加知识库地址」
  ev(`(() => { const t=[...document.querySelectorAll('.set-tab')].find(x=>x.textContent.trim().startsWith('知识库')); if(t) t.click(); return !!t; })()`);
  wait(1300);
  const kbEmpty = json(ev(`JSON.stringify({
    page: !!document.querySelector('.kb-page'),
    text: document.querySelector('.kb-empty')?.innerText || '',
    btn: [...document.querySelectorAll('button')].some(b=>b.textContent.includes('添加知识库地址')),
  })`));
  check("知识库空态：显示「添加知识库地址」", kbEmpty?.page === true && kbEmpty?.btn === true && kbEmpty.text.includes("添加知识库地址"), JSON.stringify(kbEmpty).slice(0, 140));

  // 2) 写 kb-config.json（由冒烟进程直接写 app-data），切走再切回重新挂载
  const kbRoot = fs.mkdtempSync(path.join(os.tmpdir(), "neo-pm-kbroot-"));
  fs.mkdirSync(path.join(kbRoot, "子目录"));
  fs.writeFileSync(path.join(kbRoot, "子目录", "子项.txt"), "子项文本", "utf-8");
  const kbLongName = "这是一个非常非常长的知识库文档文件名用来验证完整展示不被截断_2026.md";
  fs.writeFileSync(path.join(kbRoot, kbLongName), "# 长文件名\n\n正文内容", "utf-8");
  fs.writeFileSync(path.join(kbRoot, "说明.md"), "# 说明\n\n知识库说明正文", "utf-8");
  fs.writeFileSync(path.join(kbRoot, "图片.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
  fs.writeFileSync(path.join(kbRoot, "页面.html"), "<h1>HTML 页面</h1>", "utf-8");
  fs.writeFileSync(path.join(kbRoot, "忽略.bin"), "x");
  // 拉开三个文件的修改时间，供时间排序校验（新→旧：长文件名 > 页面.html > 图片.png > 说明.md）
  {
    const nowSec = Date.now() / 1000;
    try {
      fs.utimesSync(path.join(kbRoot, "说明.md"), nowSec - 3600 * 3, nowSec - 3600 * 3);
      fs.utimesSync(path.join(kbRoot, "图片.png"), nowSec - 3600 * 2, nowSec - 3600 * 2);
      fs.utimesSync(path.join(kbRoot, "页面.html"), nowSec - 3600, nowSec - 3600);
      fs.utimesSync(path.join(kbRoot, kbLongName), nowSec, nowSec);
    } catch { /* ignore */ }
  }
  fs.writeFileSync(path.join(dataDir, "kb-config.json"), JSON.stringify({ rootDir: kbRoot }), "utf-8");

  ev(`(() => { const t=[...document.querySelectorAll('.set-tab')].find(x=>x.textContent.includes('全部项目')); if(t) t.click(); return true; })()`);
  wait(700);
  ev(`(() => { const t=[...document.querySelectorAll('.set-tab')].find(x=>x.textContent.includes('知识库')); if(t) t.click(); return true; })()`);
  wait(1600);
  const kbList = json(ev(`JSON.stringify({
    folders: [...document.querySelectorAll('.kb-folder-item')].map(c => c.querySelector('.kb-folder-name')?.textContent.trim()),
    files: [...document.querySelectorAll('.kb-knowledge')].map(c => c.querySelector('.kb-knowledge-name')?.textContent.trim()),
    folderIcon: !!document.querySelector('.kb-folder-item .kb-folder-glyph'),
    folderTop: document.querySelector('.kb-folders')?.getBoundingClientRect().top ?? -1,
    filesTop: document.querySelector('.kb-files')?.getBoundingClientRect().top ?? -1,
  })`));
  const kbNames = [...(kbList?.folders || []), ...(kbList?.files || [])];
  check("知识库列表：读取根目录内容", kbNames.length === 5, JSON.stringify(kbNames));
  check("文件夹与文件分区展示（文件夹在上、知识点在下）", (kbList?.folders || []).includes("子目录") && (kbList?.files || []).length === 4 && kbList.folderTop < kbList.filesTop, JSON.stringify(kbList));
  check("文件夹为文件夹图标 + 名称形式", kbList?.folderIcon === true, JSON.stringify(kbList?.folders));
  check("不支持的类型不展示", !kbNames.includes("忽略.bin"), JSON.stringify(kbNames));
  const kbLongFit = json(ev(`JSON.stringify((() => { const el = [...document.querySelectorAll('.kb-knowledge-name')].find(e => e.textContent.includes('非常非常长')); return el ? { full: el.textContent.includes('2026'), fit: el.scrollWidth <= el.clientWidth + 1, centered: getComputedStyle(el).textAlign === 'center' } : null; })())`));
  check("长文件名完整展示且居中", kbLongFit?.full === true && kbLongFit?.fit === true && kbLongFit?.centered === true, JSON.stringify(kbLongFit));
  wait(700);
  const kbPrev = json(ev(`JSON.stringify({
    html: [...document.querySelectorAll('.kb-preview-html')].map(e => e.innerText).join(' '),
    pageH: document.querySelector('.kb-preview-page')?.getBoundingClientRect().height || 0,
  })`));
  check("卡片首屏内容预览（非类型文字）", kbPrev?.html.includes("知识库说明正文"), (kbPrev?.html || "").slice(0, 60));
  check("知识点预览区域放大（高度 >= 200px）", (kbPrev?.pageH || 0) >= 200, JSON.stringify({ h: kbPrev?.pageH }));
  shot("knowledge-list");

  // 2.1) 文件名搜索 + 排序 + 空白处右键
  await fillPh("搜索文件名", "说明");
  wait(500);
  const kbSearch = json(ev(`JSON.stringify({ files: [...document.querySelectorAll('.kb-knowledge-name')].map(e => e.textContent.trim()), folders: document.querySelectorAll('.kb-folder-item').length })`));
  check("文件名模糊搜索生效", JSON.stringify(kbSearch?.files) === JSON.stringify(["说明.md"]) && kbSearch?.folders === 0, JSON.stringify(kbSearch));
  await fillPh("搜索文件名", "");
  wait(500);
  const kbSortOpts = json(ev(`JSON.stringify([...document.querySelectorAll('.kb-sort-select option')].map(o => o.textContent.trim()))`));
  check("排序下拉三项齐全", JSON.stringify(kbSortOpts) === JSON.stringify(["名称排序", "时间排序", "类型排序"]), JSON.stringify(kbSortOpts));
  ev(`(() => { const s = document.querySelector('.kb-sort-select'); if (!s) return false; s.value = 'time'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  wait(500);
  const kbTimeOrder = json(ev(`JSON.stringify([...document.querySelectorAll('.kb-knowledge-name')].map(e => e.textContent.trim()))`));
  check("时间排序生效（新→旧）", kbTimeOrder?.[0] === kbLongName, JSON.stringify((kbTimeOrder || []).map(x => x.slice(0, 10))));
  ev(`(() => { const s = document.querySelector('.kb-sort-select'); if (!s) return false; s.value = 'name'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  wait(500);
  // 空白处右键：在 .kb-files 容器上触发（验证不是在 .kb-body 自身才生效）
  ev(`(() => { const b = document.querySelector('.kb-files') || document.querySelector('.kb-body'); if (!b) return false; b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 320, clientY: 640 })); return true; })()`);
  wait(500);
  const kbBlankMenu = json(ev(`JSON.stringify([...document.querySelectorAll('.kb-menu-item')].map(b => b.textContent.trim()))`));
  check("空白区域右键菜单（新建知识点/刷新）", JSON.stringify(kbBlankMenu) === JSON.stringify(["新建知识点", "刷新"]), JSON.stringify(kbBlankMenu));
  ev(`(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true; })()`);
  wait(400);
  check("关闭右键菜单后列表仍在", ev(`document.querySelectorAll('.kb-knowledge').length === 4`) === "true");

  // 3) 进入文件夹 + 返回上一级
  ev(`(() => { const c = document.querySelector('.kb-folder-item'); if (c) c.click(); return !!c; })()`);
  wait(1300);
  const kbSub = json(ev(`JSON.stringify({
    names: [...document.querySelectorAll('.kb-knowledge-name')].map(e=>e.textContent.trim()),
    backDisabled: document.querySelector('.kb-back-btn')?.disabled,
  })`));
  check("进入文件夹：展示子项、返回上一级可用", Array.isArray(kbSub?.names) && kbSub.names.includes("子项.txt") && kbSub.backDisabled === false, JSON.stringify(kbSub));
  ev(`document.querySelector('.kb-back-btn')?.click()`);
  wait(1300);
  check("返回上一级回到根目录", ev(`document.querySelectorAll('.kb-folder-item, .kb-knowledge').length === 5`) === "true");

  // 4) 预览 md
  const clickKbCard = (name) => ev(`(() => { const c = [...document.querySelectorAll('.kb-knowledge')].find(x => x.querySelector('.kb-knowledge-name')?.textContent.trim() === ${JSON.stringify(name)}); if (c) c.click(); return !!c; })()`);
  clickKbCard("说明.md");
  wait(1400);
  const kbp = json(ev(`JSON.stringify({ panel: !!document.querySelector('.kbp-wrap'), html: document.querySelector('.kbp-html')?.innerText || '' })`));
  check("点击 md 卡片预览并渲染", kbp?.panel === true && kbp.html.includes("知识库说明正文"), JSON.stringify(kbp).slice(0, 120));
  ev(`document.querySelector('.float-panel-close')?.click()`);
  wait(600);

  // 5) 预览 html：沙箱 iframe
  clickKbCard("页面.html");
  wait(1400);
  const kbHtml = json(ev(`JSON.stringify({ iframe: !!document.querySelector('iframe.kbp-frame'), sandbox: document.querySelector('iframe.kbp-frame')?.getAttribute('sandbox') })`));
  check("HTML 预览使用沙箱 iframe", kbHtml?.iframe === true && kbHtml.sandbox === "", JSON.stringify(kbHtml));
  ev(`document.querySelector('.float-panel-close')?.click()`);
  wait(600);

  // 6) 右键菜单 + 新建知识点
  ev(`(() => { const c = [...document.querySelectorAll('.kb-knowledge')].find(x => x.querySelector('.kb-knowledge-name')?.textContent.trim() === '说明.md'); if (!c) return false; c.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 220, clientY: 220 })); return true; })()`);
  wait(500);
  const kbMenu = json(ev(`JSON.stringify([...document.querySelectorAll('.kb-menu-item')].map(b => b.textContent.trim()))`));
  check("文件右键菜单（顺序：默认程序打开→打开文件夹→新建知识点→复制路径）", JSON.stringify(kbMenu) === JSON.stringify(["使用默认程序打开", "打开文件夹", "新建知识点", "复制路径"]), JSON.stringify(kbMenu));
  ev(`(() => { const b = [...document.querySelectorAll('.kb-menu-item')].find(x => x.textContent.trim() === '新建知识点'); if (!b) return false; b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); b.click(); return true; })()`);
  wait(900);
  const kbn = json(ev(`JSON.stringify({ modal: !!document.querySelector('.kbn-wrap'), opts: [...document.querySelectorAll('.kbn-select option')].map(o => o.value), sameRow: (() => { const s = document.querySelector('.kbn-select'), i = document.querySelector('.kbn-input'); if (!s || !i) return false; return Math.abs(s.getBoundingClientRect().top - i.getBoundingClientRect().top) < 8; })() })`));
  check("新建知识点弹窗：类型与标题同行 + md/html 下拉", kbn?.modal === true && JSON.stringify(kbn.opts) === JSON.stringify(["md", "html"]) && kbn.sameRow === true, JSON.stringify(kbn));
  // 切换 html → 富文本框
  ev(`(() => { const s = document.querySelector('.kbn-select'); if (!s) return false; s.value = 'html'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  wait(800);
  const kbnHtml = json(ev(`JSON.stringify({ rich: !!document.querySelector('.kbn-wrap .rich-editor'), textarea: !!document.querySelector('.kbn-wrap .kbn-textarea') })`));
  check("切换 html 类型使用富文本框", kbnHtml?.rich === true && kbnHtml?.textarea === false, JSON.stringify(kbnHtml));
  ev(`(() => { const s = document.querySelector('.kbn-select'); if (!s) return false; s.value = 'md'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  wait(500);
  await fillPh("知识点标题", "冒烟知识点");
  await fillPh("输入 Markdown", "# 冒烟\n\n来自冒烟测试");
  clickExact("保存");
  wait(1900);
  const kbCreatedFile = path.join(kbRoot, "冒烟知识点.md");
  const kbCreated = fs.existsSync(kbCreatedFile) ? fs.readFileSync(kbCreatedFile, "utf-8") : "";
  check("保存后直接在文件夹中创建 md 文件", kbCreated.includes("来自冒烟测试"), kbCreated.slice(0, 40).replace(/\n/g, " "));
  const kbAfter = json(ev(`JSON.stringify([...document.querySelectorAll('.kb-knowledge-name')].map(e => e.textContent.trim()))`));
  check("新知识点出现在列表中", Array.isArray(kbAfter) && kbAfter.includes("冒烟知识点.md"), JSON.stringify(kbAfter));
  shot("knowledge-created");
  try { fs.rmSync(kbRoot, { recursive: true, force: true }); } catch { /* ignore */ }
  // ===== 项目详情接口拆分 + 导图预览（V3.6.0） =====
  const pid = pA?.data?.id;
  // 造两条任务（带重试：偶发首个 POST 未写入时补一次）与一条备注
  const postRetry = async (url, payload) => {
    let r = await fetchJson(url, "POST", payload);
    for (let i = 0; !r?.ok && i < 2; i++) { await new Promise((s) => setTimeout(s, 300)); r = await fetchJson(url, "POST", payload); }
    return r;
  };
  const t1R = await postRetry(`${API}/projects/${pid}/tasks`, { name: "冒烟任务甲", description: "任务描述甲" });
  const t2R = await postRetry(`${API}/projects/${pid}/tasks`, { name: "冒烟任务乙" });
  const n1R = await postRetry(`${API}/projects/${pid}/notes`, { content: "冒烟备注内容一" });
  check("造数据：两条任务 + 一条备注", t1R?.ok === true && t2R?.ok === true && n1R?.ok === true, JSON.stringify({ t1: t1R, t2: t2R, n1: n1R }).slice(0, 160));
  const detailR = await fetchJson(`${API}/projects/${pid}`);
  const dd = detailR?.data || {};
  check("详情接口瘦身：只给基础信息与 stats，不带各分类数据", dd.id === pid && !!dd.stats && dd.tasks === undefined && dd.files === undefined && dd.folders === undefined && dd.notes === undefined && dd.requirements === undefined && dd.plans === undefined, Object.keys(dd).join(","));
  const statsR = await fetchJson(`${API}/projects/${pid}/stats`);
  const statKeys = ["taskCount", "incompleteTaskCount", "requirementCount", "planCount", "verificationCount", "fileCount", "noteCount", "auditCount"];
  check("stats 接口字段齐全（含验证/审计计数）", !!statsR?.data && statKeys.every((k) => typeof statsR.data[k] === "number") && statsR.data.taskCount === 2 && statsR.data.noteCount === 1, JSON.stringify(statsR?.data));
  const treeR = await fetchJson(`${API}/projects/${pid}/tasks?view=tree`);
  check("任务树接口返回树结构", Array.isArray(treeR?.data) && treeR.data.length === 2 && treeR.data.some((t) => t.name === "冒烟任务甲"), JSON.stringify(treeR?.data?.map((t) => t.name)));
  const notesR = await fetchJson(`${API}/projects/${pid}/notes`);
  check("备注列表接口可用", Array.isArray(notesR?.data) && notesR.data.some((n) => String(n.content || "").includes("冒烟备注内容一")), JSON.stringify(notesR?.data?.length));

  // 进入项目详情
  ev(`(() => { const t=[...document.querySelectorAll('.set-tab')].find(x=>x.textContent.includes('全部项目')); if(t) t.click(); return true; })()`);
  wait(1500);
  ev(`(() => { const c=[...document.querySelectorAll('.project-card')].find(x=>x.textContent.includes('冒烟项目甲')); if(!c) return false; c.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); return true; })()`);
  wait(2400);
  const pd = json(ev(`JSON.stringify({
    meta: document.querySelector('.meta-title')?.textContent.trim() || '',
    graphBtn: (() => { const b = document.querySelector('.meta-actions button[title="导图预览"]'); if (!b) return null; const s = b.nextElementSibling; return { exists: true, leftOfStatus: s ? b.getBoundingClientRect().right <= s.getBoundingClientRect().left + 4 : false }; })(),
    taskNames: [...document.querySelectorAll('.task-card .task-name')].map(e => e.textContent.trim()),
  })`));
  check("项目详情加载：基础信息 + 任务 tab 自取数据渲染", pd?.meta === "冒烟项目甲" && Array.isArray(pd?.taskNames) && pd.taskNames.includes("冒烟任务甲"), JSON.stringify(pd)?.slice(0, 160));
  check("导图预览按钮在状态按钮左侧", pd?.graphBtn?.exists === true && pd.graphBtn.leftOfStatus === true, JSON.stringify(pd?.graphBtn));

  // 备注 tab 自取数据
  ev(`(() => { const b = [...document.querySelectorAll('.tab-btn')].find(x => x.textContent.trim().startsWith('备注')); if (!b) return false; b.click(); return true; })()`);
  wait(1600);
  const notePanel = json(ev(`JSON.stringify([...document.querySelectorAll('.note-card .note-content')].map(e => e.innerText.trim()))`));
  check("备注 tab 自取数据并渲染", Array.isArray(notePanel) && notePanel.some((t) => t.includes("冒烟备注内容一")), JSON.stringify(notePanel));

  // 导图预览：打开、节点、收起/展开、缩放、返回
  ev(`document.querySelector('.meta-actions button[title="导图预览"]')?.click()`);
  wait(2200);
  const gp = json(ev(`JSON.stringify({
    overlay: !!document.querySelector('.graph-overlay'),
    title: document.querySelector('.graph-title')?.textContent.trim() || '',
    root: document.querySelector('.graph-overlay .gn-project .gn-name')?.textContent.trim() || '',
    cats: [...document.querySelectorAll('.graph-overlay .gn-cat .gn-name')].map(e => e.textContent.trim()),
    catCounts: [...document.querySelectorAll('.graph-overlay .gn-cat .gn-count')].map(e => e.textContent.trim()),
    tasks: [...document.querySelectorAll('.graph-overlay .gn-task .gn-name')].map(e => e.textContent.trim()),
    noteText: document.querySelector('.graph-overlay .gn-note .gn-note-content')?.innerText.trim() || '',
    noteBox: (() => { const e = document.querySelector('.graph-overlay .gn-note'); if (!e) return null; return { w: e.offsetWidth, h: e.offsetHeight }; })(),
    tools: ['.graph-back', 'button[title="缩小"]', 'button[title="放大"]', 'button[title="适应画布"]', 'button[title="一键全部展开"]', 'button[title="一键全部收起"]'].map(s => !!document.querySelector('.graph-overlay ' + s)),
    zoom: document.querySelector('.graph-zoom')?.textContent.trim() || '',
  })`));
  check("导图预览打开：根节点 + 6 分类分支", gp?.overlay === true && gp.root === "冒烟项目甲" && JSON.stringify(gp?.cats) === JSON.stringify(["任务", "需求", "方案", "验证", "备注", "文件"]), JSON.stringify({ cats: gp?.cats, root: gp?.root }));
  check("导图任务节点展示（含描述）", (gp?.tasks || []).includes("冒烟任务甲") && (gp?.tasks || []).includes("冒烟任务乙"), JSON.stringify(gp?.tasks));
  // 备注卡片：宽度固定 360，高度随内容撑开（单行短文即一行高度，不截断）
  check("导图备注卡片展示全文且宽度足够", (gp?.noteText || "").includes("冒烟备注内容一") && (gp?.noteBox?.w || 0) >= 300 && (gp?.noteBox?.h || 0) >= 30, JSON.stringify(gp?.noteBox));
  check("导图控件齐全（返回/缩放/适应/展开收起）", Array.isArray(gp?.tools) && gp.tools.every(Boolean), JSON.stringify(gp?.tools));
  shot("graph-preview");

  // 收起一个分类（任务）→ 任务节点消失；再展开回来
  ev(`(() => { const b = [...document.querySelectorAll('.graph-overlay .gn-cat')].find(x => x.textContent.includes('任务')); if (!b) return false; b.click(); return true; })()`);
  wait(500);
  const collapsedTasks = json(ev(`JSON.stringify({ n: document.querySelectorAll('.graph-overlay .gn-task').length, caret: [...document.querySelectorAll('.graph-overlay .gn-cat')].find(x => x.textContent.includes('任务'))?.textContent.includes('+') })`));
  check("点击分类可收起（任务节点隐藏）", collapsedTasks?.n === 0 && collapsedTasks.caret === true, JSON.stringify(collapsedTasks));
  ev(`(() => { const b = [...document.querySelectorAll('.graph-overlay .gn-cat')].find(x => x.textContent.includes('任务')); if (!b) return false; b.click(); return true; })()`);
  wait(500);
  check("再次点击分类可展开", ev(`document.querySelectorAll('.graph-overlay .gn-task').length`) === "2");

  // 缩放
  const z0 = gp?.zoom;
  ev(`document.querySelector('.graph-overlay button[title="放大"]')?.click()`);
  wait(700);
  const z1 = str(ev(`JSON.stringify(document.querySelector('.graph-zoom')?.textContent.trim() || '')`));
  check("放大按钮改变缩放比例", !!z1 && z1 !== z0, `${z0} -> ${z1}`);

  // 一键全部收起 / 全部展开
  ev(`document.querySelector('.graph-overlay button[title="一键全部收起"]')?.click()`);
  wait(600);
  const allCollapsed = json(ev(`JSON.stringify({ n: document.querySelectorAll('.graph-overlay .gn-task, .graph-overlay .gn-note').length })`));
  check("一键全部收起：各分支节点隐藏", allCollapsed?.n === 0, JSON.stringify(allCollapsed));
  ev(`document.querySelector('.graph-overlay button[title="一键全部展开"]')?.click()`);
  wait(700);
  const allExpanded = json(ev(`JSON.stringify({ n: document.querySelectorAll('.graph-overlay .gn-task, .graph-overlay .gn-note').length })`));
  check("一键全部展开：节点恢复", (allExpanded?.n || 0) >= 3, JSON.stringify(allExpanded));

  // 返回项目详情
  ev(`document.querySelector('.graph-overlay .graph-back')?.click()`);
  wait(800);
  check("点返回关闭导图回到项目详情", ev(`!document.querySelector('.graph-overlay') && !!document.querySelector('.meta-title')`) === "true");
  shot("graph-closed");
} finally {
  // ===== 汇总 =====
  const failed = results.filter((r) => !r.pass);
  console.log("\n=============== 冒烟汇总 ===============");
  console.log(`共 ${results.length} 项，通过 ${results.length - failed.length}，失败 ${failed.length}`);
  failed.forEach((f) => console.log(`  ✘ ${f.label} → ${f.detail}`));
  stopAll();
  process.exit(failed.length ? 1 : 0);
}

/** 简易 JSON 请求（用于清库/造数据） */
async function fetchJson(url, method = "GET", body = null) {
  return new Promise((resolve) => {
    const payload = body === null ? null : JSON.stringify(body);
    const headers = payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {};
    const req = http.request(url, { method, headers }, (res) => {
      let raw = "";
      res.on("data", (c) => { raw += c; });
      res.on("end", () => { try { resolve(JSON.parse(raw)); } catch { resolve(null); } });
    });
    req.on("error", () => resolve(null));
    if (payload) req.write(payload);
    req.end();
  });
}
