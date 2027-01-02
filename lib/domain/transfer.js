/**
 * 数据导入导出域模块（zip 压缩包）
 *
 * 导出块：quick（临时任务）/ projects（项目 + 全部子数据）/ customers（客户）/ dict（字典）/ kb（知识库文件）
 * 导入规则（按名称去重）：
 * - 字典分类按 name、字典明细按同分类内 name 判重；客户按 name；项目按 name；临时任务按 content 文本
 * - 同名已存在 → 跳过（不覆盖、不导入其子数据）；不存在 → 生成新 id 插入并重映射子表 id
 * - 导入写入一个事务，失败整体回滚
 * - 知识库：包内有 kb/files/* 且当前未设置根目录时返回 needKbRoot（不导入），由前端弹窗让用户先设根目录或放弃
 */
import fs from "node:fs";
import path from "node:path";
import { createZip, readZip } from "../zip.js";

export const TRANSFER_PARTS = ["quick", "projects", "customers", "dict", "kb"];

export function createTransferModule(ctx) {
  const { db, shortId, dataDir } = ctx;

  const nowIso = () => new Date().toISOString();

  // ===== KB 配置（与 routes/modules/knowledge.js 一致：dataDir/kb-config.json）=====

  function kbConfigPath() {
    return path.join(dataDir || "", "kb-config.json");
  }

  function readKbRoot() {
    try {
      const j = JSON.parse(fs.readFileSync(kbConfigPath(), "utf-8"));
      return String(j?.rootDir || "").trim();
    } catch {
      return "";
    }
  }

  function walkDir(root) {
    const out = [];
    const walk = (absDir, relPrefix) => {
      let ents;
      try {
        ents = fs.readdirSync(absDir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const ent of ents) {
        // 隐藏项不导出：以点开头的目录 / 文件（.git / .obsidian 等）
        if (ent.name.startsWith(".")) continue;
        const abs = path.join(absDir, ent.name);
        const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
        if (ent.isDirectory()) walk(abs, rel);
        else if (ent.isFile()) out.push({ rel, abs });
      }
    };
    walk(path.resolve(root), "");
    return out;
  }

  // ===== 导出 =====

  function exportFilename(d = new Date()) {
    const p = (n) => String(n).padStart(2, "0");
    return `neo-pm-export-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.zip`;
  }

  function exportBundle(parts) {
    const selected = Array.isArray(parts) ? TRANSFER_PARTS.filter((p) => parts.includes(p)) : [];
    if (!selected.length) throw new Error("请至少选择一项导出内容");

    const entries = [];
    const counts = {};
    const manifest = { format: "neo-pm-export", version: 1, exportedAt: nowIso(), parts: selected, counts };

    if (selected.includes("dict")) {
      const categories = db.prepare("SELECT * FROM dict_categories ORDER BY sort IS NULL, sort, created_at, id").all();
      const items = db.prepare("SELECT * FROM dict_items ORDER BY category_id, sort IS NULL, sort, created_at, id").all();
      entries.push({ name: "dicts.json", data: JSON.stringify({ categories, items }) });
      counts.dictCategories = categories.length;
      counts.dictItems = items.length;
    }

    if (selected.includes("customers")) {
      const customers = db.prepare("SELECT * FROM customers ORDER BY created_at, id").all();
      const customerFiles = db.prepare("SELECT * FROM customer_files WHERE customer_id IN (SELECT id FROM customers)").all();
      const customerNotes = db.prepare("SELECT * FROM customer_notes WHERE customer_id IN (SELECT id FROM customers)").all();
      entries.push({ name: "customers.json", data: JSON.stringify({ customers, customerFiles, customerNotes }) });
      counts.customers = customers.length;
    }

    if (selected.includes("projects")) {
      const P = "SELECT id FROM projects";
      const T = `SELECT id FROM tasks WHERE project_id IN (${P})`;
      const projects = db.prepare("SELECT * FROM projects ORDER BY created_at, id").all();
      const tasks = db.prepare(`SELECT * FROM tasks WHERE project_id IN (${P})`).all();
      const fileFolders = db.prepare(`SELECT * FROM file_folders WHERE project_id IN (${P})`).all();
      const files = db.prepare(`SELECT * FROM files WHERE project_id IN (${P})`).all();
      const taskFileRefs = db.prepare(`SELECT * FROM task_file_refs WHERE task_id IN (${T})`).all();
      const notes = db.prepare(`SELECT * FROM notes WHERE project_id IN (${P})`).all();
      const annotations = db.prepare(`SELECT * FROM annotations WHERE task_id IN (${T})`).all();
      const projectSummaries = db.prepare(`SELECT * FROM project_summaries WHERE project_id IN (${P})`).all();
      const auditLogs = db.prepare(`SELECT * FROM audit_logs WHERE project_id IN (${P})`).all();
      const plans = db.prepare(`SELECT * FROM plans WHERE project_id IN (${P})`).all();
      const planComments = db.prepare(
        `SELECT * FROM plan_comments WHERE plan_id IN (SELECT id FROM plans WHERE project_id IN (${P}))`
      ).all();
      const taskPlans = db.prepare(
        `SELECT * FROM task_plans WHERE task_id IN (${T}) OR plan_id IN (SELECT id FROM plans WHERE project_id IN (${P}))`
      ).all();
      const requirements = db.prepare(`SELECT * FROM requirements WHERE project_id IN (${P})`).all();
      const requirementPlans = db.prepare(
        `SELECT * FROM requirement_plans WHERE requirement_id IN (SELECT id FROM requirements WHERE project_id IN (${P})) OR plan_id IN (SELECT id FROM plans WHERE project_id IN (${P}))`
      ).all();
      const comments = db.prepare(`SELECT * FROM comments WHERE project_id IN (${P})`).all();
      const versions = db.prepare(`SELECT * FROM versions WHERE project_id IN (${P})`).all();
      const verifications = db.prepare(`SELECT * FROM verifications WHERE project_id IN (${P})`).all();
      const verificationItems = db.prepare(
        `SELECT * FROM verification_items WHERE verification_id IN (SELECT id FROM verifications WHERE project_id IN (${P}))`
      ).all();
      const verificationCategories = db.prepare(`SELECT * FROM verification_categories WHERE project_id IN (${P})`).all();
      const projectCustomers = db.prepare("SELECT * FROM project_customers").all();

      entries.push({
        name: "projects.json",
        data: JSON.stringify({
          projects, tasks, fileFolders, files, taskFileRefs, notes, annotations, projectSummaries,
          auditLogs, plans, planComments, taskPlans, requirements, requirementPlans, comments,
          versions, verifications, verificationItems, verificationCategories, projectCustomers,
        }),
      });
      counts.projects = projects.length;
      counts.tasks = tasks.length;
      counts.files = files.length;
      counts.auditLogs = auditLogs.length;
    }

    if (selected.includes("quick")) {
      const tasks = db.prepare("SELECT * FROM quick_tasks ORDER BY created_at, id").all();
      entries.push({ name: "quick-tasks.json", data: JSON.stringify({ tasks }) });
      counts.quickTasks = tasks.length;
    }

    if (selected.includes("kb")) {
      const root = readKbRoot();
      let fileCount = 0;
      if (root && fs.existsSync(root)) {
        for (const f of walkDir(root)) {
          try {
            entries.push({ name: `kb/files/${f.rel}`, data: fs.readFileSync(f.abs) });
            fileCount += 1;
          } catch { /* 单文件读失败跳过 */ }
        }
      }
      entries.push({ name: "kb/config.json", data: JSON.stringify({ rootDir: root, name: root ? path.basename(root) : "" }) });
      counts.kbFiles = fileCount;
    }

    const zipBuffer = createZip([{ name: "manifest.json", data: JSON.stringify(manifest, null, 2) }, ...entries]);
    return { buffer: zipBuffer, filename: exportFilename(), manifest };
  }

  // ===== 导入 =====

  function insertRow(table, row) {
    const cols = Object.keys(row);
    const sql = `INSERT INTO ${table} (${cols.map((c) => `"${c}"`).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`;
    db.prepare(sql).run(...cols.map((c) => row[c]));
  }

  function insertIgnore(table, row) {
    const cols = Object.keys(row);
    const sql = `INSERT OR IGNORE INTO ${table} (${cols.map((c) => `"${c}"`).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`;
    db.prepare(sql).run(...cols.map((c) => row[c]));
  }

  /** 重映射 JSON 数组里的 id（如 verifications.task_ids / plan_ids） */
  function remapIdList(raw, map) {
    if (!raw) return raw;
    try {
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return raw;
      return JSON.stringify(arr.map((x) => map.get(x) ?? x));
    } catch {
      return raw;
    }
  }

  function importBundle(buffer, opts = {}) {
    const kbMode = ["auto", "use", "skip"].includes(opts.kbMode) ? opts.kbMode : "auto";
    const entries = readZip(buffer);

    const manifestBuf = entries.get("manifest.json");
    if (!manifestBuf) throw new Error("不是有效的导出压缩包（缺少 manifest.json）");
    let manifest;
    try {
      manifest = JSON.parse(manifestBuf.toString("utf-8"));
    } catch {
      throw new Error("manifest.json 解析失败");
    }
    if (manifest?.format !== "neo-pm-export") throw new Error("不是「项目管理」导出的压缩包");

    const kbFileEntries = [...entries.keys()].filter((n) => n.startsWith("kb/files/"));
    const kbRoot = readKbRoot();

    if (kbMode === "auto" && kbFileEntries.length && !kbRoot) {
      return { needKbRoot: true, kbFileCount: kbFileEntries.length, manifest };
    }
    if (kbMode === "use" && kbFileEntries.length && !kbRoot) {
      throw new Error("尚未设置知识库根目录");
    }
    if (kbMode !== "skip" && kbFileEntries.length && kbRoot && !fs.existsSync(kbRoot)) {
      throw new Error(`知识库根目录不存在：${kbRoot}`);
    }

    const readJson = (name) => {
      const b = entries.get(name);
      if (!b) return null;
      try {
        return JSON.parse(b.toString("utf-8"));
      } catch {
        throw new Error(`${name} 解析失败`);
      }
    };
    const dicts = readJson("dicts.json");
    const customers = readJson("customers.json");
    const projects = readJson("projects.json");
    const quick = readJson("quick-tasks.json");
    if (!dicts && !customers && !projects && !quick && !kbFileEntries.length) {
      throw new Error("压缩包里没有可导入的内容");
    }

    const now = nowIso();
    const summary = {
      parts: { dict: !!dicts, customers: !!customers, projects: !!projects, quick: !!quick, kb: kbFileEntries.length > 0 && kbMode !== "skip" },
      dictCategories: { created: 0, skipped: 0 },
      dictItems: { created: 0, skipped: 0 },
      customers: { created: 0, skipped: 0 },
      customerFiles: 0,
      customerNotes: 0,
      projects: { created: 0, skipped: 0 },
      tasks: 0,
      quickTasks: { created: 0, skipped: 0 },
      kbFiles: 0,
    };

    const maps = {
      cat: new Map(), item: new Map(), cust: new Map(), proj: new Map(),
      task: new Map(), plan: new Map(), req: new Map(), folder: new Map(), file: new Map(), verif: new Map(),
    };

    function importDicts(payload) {
      for (const c of payload.categories || []) {
        const ex = db.prepare("SELECT id FROM dict_categories WHERE name = ?").get(c.name);
        if (ex) {
          maps.cat.set(c.id, ex.id);
          summary.dictCategories.skipped += 1;
          continue;
        }
        let code = String(c.code || "").trim();
        if (!code || db.prepare("SELECT 1 FROM dict_categories WHERE code = ?").get(code)) code = `dict_${shortId()}`;
        const id = shortId();
        insertRow("dict_categories", { id, code, name: c.name, remark: c.remark || "", sort: c.sort ?? null, created_at: c.created_at || now });
        maps.cat.set(c.id, id);
        summary.dictCategories.created += 1;
      }
      for (const it of payload.items || []) {
        const catId = maps.cat.get(it.category_id)
          || (db.prepare("SELECT 1 FROM dict_categories WHERE id = ?").get(it.category_id) ? it.category_id : null);
        if (!catId) { summary.dictItems.skipped += 1; continue; }
        const exName = db.prepare("SELECT id FROM dict_items WHERE category_id = ? AND name = ?").get(catId, it.name);
        if (exName) { maps.item.set(it.id, exName.id); summary.dictItems.skipped += 1; continue; }
        const exVal = db.prepare("SELECT 1 FROM dict_items WHERE category_id = ? AND value = ?").get(catId, it.value);
        if (exVal) { summary.dictItems.skipped += 1; continue; }
        const id = shortId();
        insertRow("dict_items", {
          id, category_id: catId, name: it.name, value: it.value, remark: it.remark || "",
          enabled: it.enabled ? 1 : 0, sort: it.sort ?? null, created_at: it.created_at || now,
        });
        maps.item.set(it.id, id);
        summary.dictItems.created += 1;
      }
    }

    function importCustomers(payload) {
      const filesBy = new Map();
      for (const f of payload.customerFiles || []) {
        if (!filesBy.has(f.customer_id)) filesBy.set(f.customer_id, []);
        filesBy.get(f.customer_id).push(f);
      }
      const notesBy = new Map();
      for (const n of payload.customerNotes || []) {
        if (!notesBy.has(n.customer_id)) notesBy.set(n.customer_id, []);
        notesBy.get(n.customer_id).push(n);
      }
      for (const c of payload.customers || []) {
        const ex = db.prepare("SELECT id FROM customers WHERE name = ?").get(c.name);
        if (ex) { maps.cust.set(c.id, ex.id); summary.customers.skipped += 1; continue; }
        const id = shortId();
        insertRow("customers", { id, name: c.name, en_name: c.en_name ?? null, industry: c.industry ?? null, created_at: c.created_at || now });
        maps.cust.set(c.id, id);
        summary.customers.created += 1;
        for (const f of filesBy.get(c.id) || []) {
          insertRow("customer_files", {
            id: shortId(), customer_id: id, name: f.name, path: f.path ?? null,
            size: f.size ?? null, ext: f.ext ?? null, created_at: f.created_at || now,
          });
          summary.customerFiles += 1;
        }
        for (const n of notesBy.get(c.id) || []) {
          insertRow("customer_notes", { id: shortId(), customer_id: id, content: n.content, created_at: n.created_at || now });
          summary.customerNotes += 1;
        }
      }
    }

    function importProjects(payload) {
      const groupBy = (arr) => {
        const m = new Map();
        for (const x of arr || []) {
          if (!m.has(x.project_id)) m.set(x.project_id, []);
          m.get(x.project_id).push(x);
        }
        return m;
      };
      const tasksBy = groupBy(payload.tasks);
      const foldersBy = groupBy(payload.fileFolders);
      const filesBy = groupBy(payload.files);
      const plansBy = groupBy(payload.plans);
      const reqsBy = groupBy(payload.requirements);
      const commentsBy = groupBy(payload.comments);
      const versionsBy = groupBy(payload.versions);
      const verifBy = groupBy(payload.verifications);
      const verifCatBy = groupBy(payload.verificationCategories);
      const notesBy = groupBy(payload.notes);
      const summariesBy = groupBy(payload.projectSummaries);
      const auditsBy = groupBy(payload.auditLogs);
      const planCommentsByPlan = new Map();
      for (const c of payload.planComments || []) {
        if (!planCommentsByPlan.has(c.plan_id)) planCommentsByPlan.set(c.plan_id, []);
        planCommentsByPlan.get(c.plan_id).push(c);
      }
      const verifItemsByVerif = new Map();
      for (const v of payload.verificationItems || []) {
        if (!verifItemsByVerif.has(v.verification_id)) verifItemsByVerif.set(v.verification_id, []);
        verifItemsByVerif.get(v.verification_id).push(v);
      }
      const annotationsByTask = new Map();
      for (const a of payload.annotations || []) {
        if (!annotationsByTask.has(a.task_id)) annotationsByTask.set(a.task_id, []);
        annotationsByTask.get(a.task_id).push(a);
      }

      const remapTarget = (type, id) => {
        if (type === "plan") return maps.plan.get(id) || id;
        if (type === "requirement") return maps.req.get(id) || id;
        return id;
      };

      for (const p of payload.projects || []) {
        const ex = db.prepare("SELECT id FROM projects WHERE name = ?").get(p.name);
        if (ex) { summary.projects.skipped += 1; continue; }

        const id = shortId();
        let setVal = null;
        if (p.project_set_id) {
          setVal = maps.item.get(p.project_set_id)
            || (db.prepare("SELECT 1 FROM dict_items WHERE id = ?").get(p.project_set_id) ? p.project_set_id : null);
        }
        insertRow("projects", {
          id, name: p.name, description: p.description ?? "", members: p.members ?? "[]",
          plan_start: p.plan_start ?? null, plan_end: p.plan_end ?? null, status: p.status ?? "待开始",
          project_set_id: setVal, session_ids: p.session_ids ?? "[]",
          archived: p.archived ? 1 : 0, archived_at: p.archived_at ?? null,
          pinned: p.pinned ? 1 : 0, created_at: p.created_at || now, risk_config: p.risk_config ?? null,
        });
        maps.proj.set(p.id, id);
        summary.projects.created += 1;

        // tasks（自引用 parent_task_id 两趟）
        const tasks = tasksBy.get(p.id) || [];
        for (const t of tasks) {
          const tid = shortId();
          insertRow("tasks", {
            id: tid, project_id: id, parent_task_id: null, index_num: t.index_num ?? 0, name: t.name,
            description: t.description ?? "", done: t.done ? 1 : 0, done_at: t.done_at ?? null,
            assignees: t.assignees ?? null, start_date: t.start_date ?? null, end_date: t.end_date ?? null,
            priority: t.priority ?? "P3", is_milestone: t.is_milestone ? 1 : 0, created_at: t.created_at || now,
          });
          maps.task.set(t.id, tid);
          summary.tasks += 1;
        }
        for (const t of tasks) {
          const parent = t.parent_task_id ? maps.task.get(t.parent_task_id) : null;
          if (parent) db.prepare("UPDATE tasks SET parent_task_id = ? WHERE id = ?").run(parent, maps.task.get(t.id));
        }

        // 文件夹（自引用 parent_id 两趟）
        const folders = foldersBy.get(p.id) || [];
        for (const f of folders) {
          const fid = shortId();
          insertRow("file_folders", { id: fid, project_id: id, parent_id: null, name: f.name, created_at: f.created_at || now });
          maps.folder.set(f.id, fid);
        }
        for (const f of folders) {
          const parent = f.parent_id ? maps.folder.get(f.parent_id) : null;
          if (parent) db.prepare("UPDATE file_folders SET parent_id = ? WHERE id = ?").run(parent, maps.folder.get(f.id));
        }

        // 文件（只导记录，不打包文件本体）
        for (const f of filesBy.get(p.id) || []) {
          const fid = shortId();
          insertRow("files", {
            id: fid, project_id: id, name: f.name, path: f.path ?? null, size: f.size ?? null,
            ext: f.ext ?? null, indexed: f.indexed ?? 0, digest: f.digest ?? null,
            uploaded_at: f.uploaded_at || now,
            folder_id: f.folder_id ? (maps.folder.get(f.folder_id) || null) : null,
          });
          maps.file.set(f.id, fid);
        }

        const taskOldIds = new Set(tasks.map((t) => t.id));
        for (const r of payload.taskFileRefs || []) {
          if (!taskOldIds.has(r.task_id)) continue;
          const tid = maps.task.get(r.task_id);
          const fid = maps.file.get(r.file_id);
          if (tid && fid) insertIgnore("task_file_refs", { task_id: tid, file_id: fid });
        }

        // 批注（便利贴）随任务走
        for (const t of tasks) {
          for (const a of annotationsByTask.get(t.id) || []) {
            insertRow("annotations", {
              id: shortId(), task_id: maps.task.get(t.id), content: a.content, kind: a.kind ?? "note",
              confirmed: a.confirmed ? 1 : 0, confirmed_at: a.confirmed_at ?? null, created_at: a.created_at || now,
            });
          }
        }

        // 方案 + 方案评论
        const plans = plansBy.get(p.id) || [];
        for (const pl of plans) {
          const pid = shortId();
          insertRow("plans", {
            id: pid, project_id: id, title: pl.title, content: pl.content ?? "", status: pl.status ?? "草稿",
            task_id: pl.task_id ? (maps.task.get(pl.task_id) || null) : null,
            created_at: pl.created_at || now, updated_at: pl.updated_at || now,
          });
          maps.plan.set(pl.id, pid);
        }
        for (const pl of plans) {
          for (const c of planCommentsByPlan.get(pl.id) || []) {
            insertRow("plan_comments", { id: shortId(), plan_id: maps.plan.get(pl.id), content: c.content, created_at: c.created_at || now });
          }
        }

        // 需求 + 关联表
        const reqs = reqsBy.get(p.id) || [];
        for (const rq of reqs) {
          const rid = shortId();
          insertRow("requirements", {
            id: rid, project_id: id, name: rq.name, description: rq.description ?? "",
            status: rq.status ?? "待处理", priority: rq.priority ?? "P3", created_at: rq.created_at || now,
          });
          maps.req.set(rq.id, rid);
        }
        const reqOldIds = new Set(reqs.map((r) => r.id));
        const planOldIds = new Set(plans.map((x) => x.id));
        for (const rp of payload.requirementPlans || []) {
          if (!reqOldIds.has(rp.requirement_id) && !planOldIds.has(rp.plan_id)) continue;
          const rid = maps.req.get(rp.requirement_id);
          const pid = maps.plan.get(rp.plan_id);
          if (rid && pid) insertIgnore("requirement_plans", { requirement_id: rid, plan_id: pid });
        }
        for (const tp of payload.taskPlans || []) {
          if (!taskOldIds.has(tp.task_id) && !planOldIds.has(tp.plan_id)) continue;
          const tid = maps.task.get(tp.task_id);
          const pid = maps.plan.get(tp.plan_id);
          if (tid && pid) insertIgnore("task_plans", { task_id: tid, plan_id: pid });
        }

        // 统一评论 & 版本（target_id 重映射到新方案/需求）
        for (const cm of commentsBy.get(p.id) || []) {
          insertRow("comments", {
            id: shortId(), project_id: id, target_type: cm.target_type,
            target_id: remapTarget(cm.target_type, cm.target_id), content: cm.content,
            author: cm.author ?? null, created_at: cm.created_at || now,
            updated_at: cm.updated_at ?? cm.created_at ?? now, edited: cm.edited ? 1 : 0,
            quote_text: cm.quote_text ?? null, quote_anchor: cm.quote_anchor ?? null,
          });
        }
        for (const v of versionsBy.get(p.id) || []) {
          insertRow("versions", {
            id: shortId(), project_id: id, target_type: v.target_type,
            target_id: remapTarget(v.target_type, v.target_id), version_no: v.version_no,
            title: v.title ?? "", content: v.content ?? "", extra_json: v.extra_json ?? null,
            author: v.author ?? null, label: v.label ?? null, created_at: v.created_at || now,
          });
        }

        // 验证卡 + 分类 + 验证项
        for (const vc of verifCatBy.get(p.id) || []) {
          insertRow("verification_categories", { id: shortId(), project_id: id, name: vc.name, created_at: vc.created_at || now });
        }
        for (const v of verifBy.get(p.id) || []) {
          const vid = shortId();
          insertRow("verifications", {
            id: vid, project_id: id, name: v.name, note: v.note ?? "",
            task_ids: remapIdList(v.task_ids, maps.task), plan_ids: remapIdList(v.plan_ids, maps.plan),
            created_at: v.created_at || now, updated_at: v.updated_at || now,
          });
          maps.verif.set(v.id, vid);
          for (const vi of verifItemsByVerif.get(v.id) || []) {
            insertRow("verification_items", {
              id: shortId(), verification_id: vid, category: vi.category ?? "", content: vi.content,
              note: vi.note ?? "", comment: vi.comment ?? "", kind: vi.kind ?? "human",
              instruction: vi.instruction ?? "", evidence: vi.evidence ?? null, status: vi.status ?? "pending",
              checked_at: vi.checked_at ?? null, checked_by: vi.checked_by ?? null,
              created_at: vi.created_at || now, updated_at: vi.updated_at || now,
            });
          }
        }

        for (const n of notesBy.get(p.id) || []) {
          insertRow("notes", { id: shortId(), project_id: id, content: n.content, created_at: n.created_at || now });
        }
        for (const s of summariesBy.get(p.id) || []) {
          insertRow("project_summaries", { id: shortId(), project_id: id, content: s.content, created_at: s.created_at || now, source: s.source ?? null });
        }
        for (const a of auditsBy.get(p.id) || []) {
          insertRow("audit_logs", {
            id: shortId(), project_id: id, action: a.action, target_type: a.target_type,
            target_id: a.target_id ?? null, old_value: a.old_value ?? null, new_value: a.new_value ?? null,
            created_at: a.created_at || now,
          });
        }
      }

      // 项目 ↔ 客户关联（需要项目与客户都映射到本地 id）
      if (customers) {
        for (const pc of payload.projectCustomers || []) {
          const pid = maps.proj.get(pc.project_id);
          const cid = maps.cust.get(pc.customer_id);
          if (pid && cid) insertIgnore("project_customers", { project_id: pid, customer_id: cid });
        }
      }
    }

    function importQuick(payload) {
      const keyOf = (t) => String(t.content || "").trim() || String(t.content_html || "").trim();
      const existing = new Set(db.prepare("SELECT content, content_html FROM quick_tasks").all().map(keyOf));
      for (const t of payload.tasks || []) {
        const k = keyOf(t);
        if (k && existing.has(k)) { summary.quickTasks.skipped += 1; continue; }
        insertRow("quick_tasks", {
          id: shortId(), content: t.content ?? "", content_html: t.content_html ?? "", status: t.status ?? "active",
          x: t.x ?? 40, y: t.y ?? 40, width: t.width ?? 340, height: t.height ?? 260,
          z_index: t.z_index ?? 0, color: t.color ?? "", done_at: t.done_at ?? null, archived_at: t.archived_at ?? null,
          converted_task_id: t.converted_task_id ? (maps.task.get(t.converted_task_id) || "") : "",
          converted_project: t.converted_project ?? "",
          converted_project_id: t.converted_project_id ? (maps.proj.get(t.converted_project_id) || "") : "",
          created_at: t.created_at || now,
        });
        if (k) existing.add(k);
        summary.quickTasks.created += 1;
      }
    }

    db.transaction(() => {
      if (dicts) importDicts(dicts);
      if (customers) importCustomers(customers);
      if (projects) importProjects(projects);
      if (quick) importQuick(quick);
    })();

    // 知识库文件写入（DB 事务成功后再落盘；同名覆盖）
    if (kbMode !== "skip" && kbFileEntries.length && kbRoot) {
      const root = path.resolve(kbRoot);
      for (const name of kbFileEntries) {
        const relParts = name.slice("kb/files/".length).split("/").filter((s) => s && s !== "." && s !== "..");
        if (!relParts.length) continue;
        const abs = path.resolve(root, ...relParts);
        if (!abs.startsWith(root + path.sep)) continue;
        const data = entries.get(name);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, data);
        summary.kbFiles += 1;
      }
    }

    return summary;
  }

  return { exportBundle, importBundle };
}
