<template>
  <div class="graph-overlay">
    <div class="graph-bar">
      <button class="graph-btn graph-back" title="返回项目详情" aria-label="返回项目详情" @click="$emit('close')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
      </button>
      <span class="graph-title">{{ graph?.project?.name || "导图预览" }}</span>
      <div class="graph-tools">
        <button class="graph-btn" title="缩小" @click="zoomOut()">−</button>
        <span class="graph-zoom">{{ zoomPercent }}%</span>
        <button class="graph-btn" title="放大" @click="zoomIn()">+</button>
        <button class="graph-btn" title="适应画布" @click="doFit">适应画布</button>
        <button class="graph-btn" title="一键全部展开" @click="expandAll">全部展开</button>
        <button class="graph-btn" title="一键全部收起" @click="collapseAll">全部收起</button>
      </div>
    </div>
    <div ref="canvasRef" class="graph-canvas">
      <div v-if="loading" class="graph-mask">加载中…</div>
      <div v-else-if="errorText" class="graph-mask">{{ errorText }}</div>
      <VueFlow
        v-else
        :id="GRAPH_FLOW_ID"
        :nodes="nodes"
        :edges="edges"
        :nodes-draggable="false"
        :nodes-connectable="false"
        :elements-selectable="false"
        :zoom-on-double-click="false"
        :min-zoom="0.1"
        :max-zoom="2"
        :fit-view-on-init="true"
      >
        <template #node-graph="p">
          <GraphNode
            :data="p.data"
            @toggle="onToggle"
            @annotation="onAnnotationToggle"
            @open-annotation="onOpenAnnotation"
            @resize="onAnnotationResize"
            @resize-preview="onResizePreview"
            @open="onOpen"
            @open-file="onOpenFile"
          />
        </template>
      </VueFlow>
      <!-- 批注便利贴拖拽调整尺寸的虚线预览框：覆盖在画布顶层，缩小拖拽时不会被节点遮挡 -->
      <div v-if="resizeGhost" class="gn-resize-ghost" :style="resizeGhost.style">
        <span class="gn-resize-ghost-tip">{{ resizeGhost.label }}</span>
      </div>
    </div>

    <AnnotationManagerModal
      v-model="annotShow"
      :project-id="projectId"
      :initial-task-id="annotTaskId"
      @changed="onGraphChanged"
    />
    <RequirementModal
      v-model:show="reqShow"
      :project-id="projectId"
      :requirement-id="reqId"
      mode="read"
      @close="reqShow = false"
      @changed="onGraphChanged"
    />
    <PlanModal
      v-model:show="planShow"
      :project-id="projectId"
      :plan-id="planId"
      mode="read"
      @close="planShow = false"
      @changed="onGraphChanged"
    />
    <VerificationDetailModal
      v-model:show="verShow"
      :project-id="projectId"
      :verification="verData"
      @changed="onGraphChanged"
    />
  </div>
</template>

<script setup>
import { ref, reactive, computed, nextTick, onMounted, onBeforeUnmount } from "vue";
import { VueFlow, useVueFlow } from "@vue-flow/core";
import "@vue-flow/core/dist/style.css";
import "@vue-flow/core/dist/theme-default.css";
import GraphNode from "./graph/GraphNode.vue";
import AnnotationManagerModal from "./AnnotationManagerModal.vue";
import RequirementModal from "./RequirementModal.vue";
import PlanModal from "./PlanModal.vue";
import VerificationDetailModal from "./VerificationDetailModal.vue";
import { getProjectGraph } from "../../../api/modules/graph.js";
import { openFile as openFileApi } from "../../../api/modules/file.js";
import { formatDescription } from "../../../utils/text.js";
import { toast } from "../../../toast.js";

const props = defineProps({
  projectId: { type: String, required: true },
});
const canvasRef = ref(null);
const emit = defineEmits(["close", "jump", "changed"]);

// 画布 store id：父组件与 VueFlow 必须用同一个 id，否则 useVueFlow() 会各自建一个 store，缩放/适应画布全部失效
const GRAPH_FLOW_ID = "project-graph-preview";
const { zoomIn, zoomOut, fitView, viewport } = useVueFlow(GRAPH_FLOW_ID);

const loading = ref(true);
const errorText = ref("");
const graph = ref(null);
const nodes = ref([]);
const edges = ref([]);
// 折叠状态：分类 / 有子任务的任务 / 文件夹（key = 节点 id）
const collapsed = reactive(new Set());
// 批注便利贴展开状态：任务 id → 展示该任务的批注便利贴节点
const expandedAnnots = reactive(new Set());
// 节点真实高度表（DOM 实测后回写，布局按真实高度排，避免长文本互相叠压）
const nodeHeights = reactive({});

const zoomPercent = computed(() => Math.round(((viewport && viewport.value && viewport.value.zoom) || 1) * 100));

// 六类分支定义（顺序与项目详情 tab 一致：任务 需求 方案 验证 备注 文件）
const CATS = [
  { key: "tasks", label: "任务", color: "#2563eb", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 12l2 2 4-4"/></svg>' },
  { key: "requirements", label: "需求", color: "#7c3aed", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>' },
  { key: "plans", label: "方案", color: "#d97706", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/></svg>' },
  { key: "verification", label: "验证", color: "#059669", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3 8-8"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>' },
  { key: "notes", label: "备注", color: "#db2777", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>' },
  { key: "files", label: "文件", color: "#475569", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>' },
];

// 各类节点固定宽度与首屏高度估算（真实高度在渲染后由 measureNodeHeights 实测回填）
const WIDTHS = { project: 240, category: 200, task: 260, annotation: 340, requirement: 260, plan: 280, verification: 260, note: 380, folder: 240, file: 260 };
const EST_H = { project: 54, category: 44, task: 52, annotation: 120, requirement: 44, plan: 44, verification: 44, note: 96, folder: 44, file: 44 };
function nodeHeight(id, kind) {
  return nodeHeights[id] || EST_H[kind] || 44;
}

function countTasks(list) {
  return (list || []).reduce((n, t) => n + 1 + countTasks(t.subtasks), 0);
}

// ===== 构建布局树（项目 → 6 分类 → 各条目；任务多层级 + 批注便利贴；文件含文件夹树） =====
function buildTree(g) {
  // 文件按 folderId 归组到文件夹
  const filesByFolder = new Map();
  const rootFiles = [];
  for (const f of g.files || []) {
    if (f.folderId) {
      if (!filesByFolder.has(f.folderId)) filesByFolder.set(f.folderId, []);
      filesByFolder.get(f.folderId).push(f);
    } else {
      rootFiles.push(f);
    }
  }
  const fileNode = (f) => {
    const id = `file-${f.id}`;
    return {
      id,
      kind: "file",
      w: WIDTHS.file,
      h: nodeHeight(id, "file"),
      data: { kind: "file", id: f.id, name: f.name, ext: f.ext || "", path: f.path || "" },
      children: [],
    };
  };
  const countFilesUnder = (fo) =>
    (filesByFolder.get(fo.id) || []).length + (fo.children || []).reduce((n, c) => n + countFilesUnder(c), 0);
  const folderNode = (fo) => {
    const id = `folder-${fo.id}`;
    const isCollapsed = collapsed.has(id);
    const kids = [
      ...(fo.children || []).map(folderNode),
      ...(filesByFolder.get(fo.id) || []).map(fileNode),
    ];
    return {
      id,
      kind: "folder",
      w: WIDTHS.folder,
      h: nodeHeight(id, "folder"),
      data: { kind: "folder", id: fo.id, name: fo.name, count: countFilesUnder(fo), collapsed: isCollapsed },
      children: isCollapsed ? [] : kids,
    };
  };
  const annotationNode = (taskId, a) => {
    const id = `ann-${a.id}`;
    const custom = annSizes[id];
    return {
      id,
      kind: "annotation",
      w: custom?.w || WIDTHS.annotation,
      h: custom?.h || nodeHeight(id, "annotation"),
      data: {
        kind: "annotation",
        id: a.id,
        taskId,
        contentHtml: formatDescription(a.content || ""),
        annotationKind: a.kind || "note",
        confirmed: !!a.confirmed,
        resized: !!custom,
      },
      children: [],
    };
  };
  const taskNode = (t) => {
    const id = `task-${t.id}`;
    const annots = t.annotations || [];
    const subtaskNodes = (t.subtasks || []).map(taskNode);
    const isCollapsed = collapsed.has(id);
    const annotOpen = expandedAnnots.has(t.id);
    const children = isCollapsed
      ? []
      : [
          ...(annotOpen ? annots.map((a) => annotationNode(t.id, a)) : []),
          ...subtaskNodes,
        ];
    return {
      id,
      kind: "task",
      w: WIDTHS.task,
      h: nodeHeight(id, "task"),
      data: {
        kind: "task",
        id: t.id,
        name: t.name,
        description: t.description || "",
        done: !!t.done,
        isMilestone: !!t.isMilestone,
        annotationCount: annots.length,
        pendingAnnotationCount: annots.filter((a) => !a.confirmed).length,
        hasChildren: subtaskNodes.length > 0,
        collapsed: isCollapsed,
        annotOpen,
      },
      children,
    };
  };
  const childrenOf = {
    tasks: (g.tasks || []).map(taskNode),
    requirements: (g.requirements || []).map((r) => {
      const id = `req-${r.id}`;
      return {
        id, kind: "requirement", w: WIDTHS.requirement, h: nodeHeight(id, "requirement"),
        data: { kind: "requirement", id: r.id, name: r.name, status: r.status },
        children: [],
      };
    }),
    plans: (g.plans || []).map((p) => {
      const id = `plan-${p.id}`;
      return {
        id, kind: "plan", w: WIDTHS.plan, h: nodeHeight(id, "plan"),
        data: { kind: "plan", id: p.id, title: p.title, status: p.status },
        children: [],
      };
    }),
    verification: (g.verifications || []).map((v) => {
      const id = `ver-${v.id}`;
      return {
        id, kind: "verification", w: WIDTHS.verification, h: nodeHeight(id, "verification"),
        data: {
          kind: "verification", id: v.id, name: v.name,
          note: v.note || "",
          planNames: v.planNames || [],
          taskNames: v.taskNames || [],
          progress: v.progress || { done: 0, total: 0 },
        },
        children: [],
      };
    }),
    notes: (g.notes || []).map((n) => {
      const id = `note-${n.id}`;
      return {
        id, kind: "note", w: WIDTHS.note, h: nodeHeight(id, "note"),
        data: { kind: "note", id: n.id, contentHtml: formatDescription(n.content || "") },
        children: [],
      };
    }),
    files: [...(g.folders || []).map(folderNode), ...rootFiles.map(fileNode)],
  };
  const counts = {
    tasks: countTasks(g.tasks),
    requirements: (g.requirements || []).length,
    plans: (g.plans || []).length,
    verification: (g.verifications || []).length,
    notes: (g.notes || []).length,
    files: (g.files || []).length,
  };
  const branchNodes = CATS.map((c) => {
    const id = `cat-${c.key}`;
    const isCollapsed = collapsed.has(id);
    return {
      id,
      kind: "category",
      w: WIDTHS.category,
      h: nodeHeight(id, "category"),
      data: { kind: "category", key: c.key, label: c.label, color: c.color, svg: c.svg, count: counts[c.key], collapsed: isCollapsed },
      children: isCollapsed ? [] : childrenOf[c.key],
    };
  });
  return {
    id: "root",
    kind: "project",
    w: WIDTHS.project,
    h: nodeHeight("root", "project"),
    data: { kind: "project", name: g.project?.name || "", displayStatus: g.project?.displayStatus || "" },
    children: branchNodes,
  };
}

// ===== 横向树形布局（自写 tidy：叶子按序排 y，父节点居中对齐子级跨度） =====
// 根节点右侧放「任务」分支，左侧放其余分支（需求/方案/验证/备注/文件），
// 两侧独立纵向排布，总高度取两侧较高者，减少整张导图的上下长度。
const GAP_X = 56;
const GAP_Y = 18;
function layoutSide(roots, rootW, dir) {
  const colW = [];
  const walk = (n, d) => {
    colW[d] = Math.max(colW[d] || 0, n.w);
    for (const c of n.children) walk(c, d + 1);
  };
  for (const r of roots) walk(r, 1);

  // 每一列相对根节点的 x：右侧向右递增，左侧向左递增
  const xAt = [];
  if (dir > 0) {
    let x = rootW + GAP_X;
    for (let d = 1; d < colW.length; d += 1) {
      xAt[d] = x;
      x += colW[d] + GAP_X;
    }
  } else {
    let right = -GAP_X;
    for (let d = 1; d < colW.length; d += 1) {
      xAt[d] = right - colW[d];
      right = xAt[d] - GAP_X;
    }
  }

  const positions = new Map();
  let cursorY = 0;
  const place = (n, d) => {
    if (!n.children.length) {
      positions.set(n.id, { x: xAt[d], y: cursorY });
      cursorY += n.h + GAP_Y;
    } else {
      const start = cursorY;
      for (const c of n.children) place(c, d + 1);
      const end = cursorY - GAP_Y;
      positions.set(n.id, { x: xAt[d], y: (start + end) / 2 - n.h / 2 });
    }
  };
  for (const r of roots) place(r, 1);
  return { positions, height: cursorY > 0 ? cursorY - GAP_Y : 0 };
}

function computeLayout() {
  if (!graph.value) return;
  const root = buildTree(graph.value);
  const rightRoots = root.children.filter((c) => c.kind === "category" && c.data.key === "tasks");
  const leftRoots = root.children.filter((c) => !(c.kind === "category" && c.data.key === "tasks"));

  const right = layoutSide(rightRoots, root.w, 1);
  const left = layoutSide(leftRoots, root.w, -1);
  const height = Math.max(right.height, left.height);
  const pos = new Map([...left.positions, ...right.positions]);
  pos.set(root.id, { x: 0, y: height / 2 - root.h / 2 });

  const outNodes = [];
  const outEdges = [];
  (function out(n, parent) {
    const p = pos.get(n.id);
    outNodes.push({
      id: n.id,
      type: "graph",
      position: { x: p.x, y: p.y },
      data: n.data,
      style: n.kind === "annotation" && annSizes[n.id]
        ? { width: `${n.w}px`, height: `${n.h}px` }
        : { width: `${n.w}px` },
      draggable: false,
      connectable: false,
      selectable: false,
    });
    if (parent) {
      const parentPos = pos.get(parent);
      const isLeft = p.x < parentPos.x;
      outEdges.push({
        id: `${parent}->${n.id}`,
        source: parent,
        target: n.id,
        sourceHandle: isLeft ? "source-left" : "source-right",
        targetHandle: isLeft ? "target-right" : "target-left",
        type: "default",
        class: "gedge",
        style: { stroke: edgeColor(n.kind), strokeWidth: 1.4, opacity: 0.7 },
      });
    }
    for (const c of n.children) out(c, n.id);
  })(root, null);

  nodes.value = outNodes;
  edges.value = outEdges;
}

function edgeColor(kind) {
  if (kind === "category") return "#94a3b8";
  if (kind === "task") return "#2563eb";
  if (kind === "annotation") return "#ca8a04";
  if (kind === "requirement") return "#7c3aed";
  if (kind === "plan") return "#d97706";
  if (kind === "verification") return "#059669";
  if (kind === "note") return "#db2777";
  if (kind === "folder" || kind === "file") return "#475569";
  return "#cbd5e1";
}

// ===== 渲染后实测节点高度 → 回写并重排，保证长标题/长内容不叠压 =====
function measureNodeHeights() {
  let changed = false;
  document.querySelectorAll(".graph-canvas .vue-flow__node").forEach((el) => {
    const id = el.getAttribute("data-id");
    const inner = el.querySelector(".gn");
    if (!id || !inner) return;
    const h = Math.ceil(inner.offsetHeight);
    if (!h) return;
    if (Math.abs((nodeHeights[id] || 0) - h) > 1) {
      nodeHeights[id] = h;
      changed = true;
    }
  });
  return changed;
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
let relayoutSeq = 0;
async function relayout(fitAfter = false) {
  const seq = ++relayoutSeq;
  computeLayout();
  await nextTick();
  await nextFrame();
  if (seq !== relayoutSeq) return;
  let changed = measureNodeHeights();
  let guard = 0;
  while (changed && guard < 4) {
    computeLayout();
    await nextTick();
    await nextFrame();
    if (seq !== relayoutSeq) return;
    changed = measureNodeHeights();
    guard += 1;
  }
  if (fitAfter && seq === relayoutSeq) {
    await nextTick();
    if (fitTimer) clearTimeout(fitTimer);
    fitTimer = setTimeout(doFit, 100);
  }
}

// ===== 数据加载 =====
let fitTimer = null;
async function loadGraph(initial = false) {
  if (!props.projectId) return;
  if (initial) loading.value = true;
  const res = await getProjectGraph(props.projectId, { silent: true });
  if (!res?.ok) {
    loading.value = false;
    errorText.value = res?.error || "加载导图数据失败";
    return;
  }
  errorText.value = "";
  graph.value = res.data;
  if (initial) loading.value = false;
  await relayout(initial);
}

function doFit() {
  try { fitView({ padding: 0.15 }); } catch { /* ignore */ }
}

function onGraphChanged() {
  // 弹窗内改动（批注/需求/方案）：重拉导图数据（保留展开状态）+ 通知父级刷新统计
  loadGraph(false);
  emit("changed");
}

// ===== 交互 =====
const annotShow = ref(false);
const annotTaskId = ref("");
function onAnnotationToggle(data) {
  if (expandedAnnots.has(data.id)) expandedAnnots.delete(data.id);
  else expandedAnnots.add(data.id);
  relayout(false);
}
function onOpenAnnotation(data) {
  annotTaskId.value = data.taskId;
  annotShow.value = true;
}

// 批注便利贴手动拖拽调整尺寸：按节点 id 存宽高，持久化到本地，折叠/展开后保持
const annSizes = reactive({});
const ANN_MIN_W = 200;
const ANN_MIN_H = 90;
const ANN_MAX_W = 760;
const ANN_MAX_H = 900;
function annSizeKey() {
  return `neo-pm:graph-ann-sizes:${props.projectId}`;
}
function loadAnnSizes() {
  try {
    const raw = localStorage.getItem(annSizeKey());
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object") {
      for (const [id, size] of Object.entries(parsed)) {
        if (size && size.w > 0 && size.h > 0) annSizes[id] = { w: size.w, h: size.h };
      }
    }
  } catch { /* 忽略本地缓存异常 */ }
}
function saveAnnSizes() {
  try { localStorage.setItem(annSizeKey(), JSON.stringify(annSizes)); } catch { /* ignore */ }
}
function onAnnotationResize({ id, w, h }) {
  const key = `ann-${id}`;
  annSizes[key] = {
    w: Math.round(Math.min(ANN_MAX_W, Math.max(ANN_MIN_W, w))),
    h: Math.round(Math.min(ANN_MAX_H, Math.max(ANN_MIN_H, h))),
  };
  saveAnnSizes();
  relayout(false);
}

// 拖拽调整尺寸期间的虚线虚拟矩形（只改预览框，不动真实节点，松手才应用尺寸）
const resizeGhost = ref(null);
let resizeAnchor = null;
function onResizePreview({ phase, rect, scale, w, h }) {
  if (phase === "start") {
    const c = canvasRef.value?.getBoundingClientRect();
    if (!c || !rect) return;
    resizeAnchor = {
      left: rect.left - c.left,
      top: rect.top - c.top,
      scale: scale || 1,
    };
  }
  if (phase === "end") {
    resizeGhost.value = null;
    resizeAnchor = null;
    return;
  }
  if (!resizeAnchor) return;
  const cw = Math.round(Math.min(ANN_MAX_W, Math.max(ANN_MIN_W, w)));
  const ch = Math.round(Math.min(ANN_MAX_H, Math.max(ANN_MIN_H, h)));
  resizeGhost.value = {
    label: `${cw} × ${ch}`,
    style: {
      left: `${resizeAnchor.left}px`,
      top: `${resizeAnchor.top}px`,
      width: `${cw * resizeAnchor.scale}px`,
      height: `${ch * resizeAnchor.scale}px`,
    },
  };
}

const reqShow = ref(false);
const reqId = ref(null);
const planShow = ref(false);
const planId = ref(null);
const verShow = ref(false);
const verData = ref(null);
function onOpen(data) {
  if (data.kind === "requirement") {
    reqId.value = data.id;
    reqShow.value = true;
  } else if (data.kind === "plan") {
    planId.value = data.id;
    planShow.value = true;
  } else if (data.kind === "verification") {
    verData.value = data;
    verShow.value = true;
  }
}

async function onOpenFile(data) {
  if (!data.path) { toast("无文件路径", "error"); return; }
  const res = await openFileApi(data.path);
  if (!res?.ok) toast(res?.error || "打开文件失败", "error");
}

function onToggle(data) {
  const id = data.kind === "category" ? `cat-${data.key}` : data.kind === "task" ? `task-${data.id}` : `folder-${data.id}`;
  if (collapsed.has(id)) collapsed.delete(id);
  else collapsed.add(id);
  relayout(false);
}

function expandAll() {
  collapsed.clear();
  // 全部展开包含批注便利贴：所有带批注的任务都展开其批注节点
  const walkTasks = (list) => (list || []).forEach((t) => {
    if ((t.annotations || []).length) expandedAnnots.add(t.id);
    walkTasks(t.subtasks);
  });
  walkTasks(graph.value?.tasks);
  relayout(true);
}

function collapseAll() {
  collapsed.clear();
  expandedAnnots.clear();
  for (const c of CATS) collapsed.add(`cat-${c.key}`);
  const walkTasks = (list) => (list || []).forEach((t) => {
    if ((t.subtasks || []).length) collapsed.add(`task-${t.id}`);
    walkTasks(t.subtasks);
  });
  walkTasks(graph.value?.tasks);
  const fileCount = new Map();
  for (const f of graph.value?.files || []) {
    if (f.folderId) fileCount.set(f.folderId, (fileCount.get(f.folderId) || 0) + 1);
  }
  const walkFolders = (list) => (list || []).forEach((fo) => {
    if ((fo.children || []).length || (fileCount.get(fo.id) || 0) > 0) collapsed.add(`folder-${fo.id}`);
    walkFolders(fo.children);
  });
  walkFolders(graph.value?.folders);
  relayout(true);
}

onMounted(() => {
  loadAnnSizes();
  loadGraph(true);
});
onBeforeUnmount(() => {
  if (fitTimer) clearTimeout(fitTimer);
});
</script>

<style scoped>
.graph-overlay {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background: var(--bg, #f8fafc);
}
.graph-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  background: var(--bg-card, #fff);
  border-bottom: 1px solid var(--border-light, #e5e7eb);
  flex-shrink: 0;
}
.graph-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--text, #1f2937);
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.graph-tools {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.graph-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  border: 1px solid var(--border-light, #e5e7eb);
  border-radius: 6px;
  background: var(--bg-card, #fff);
  color: var(--text-secondary, #374151);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  white-space: nowrap;
}
.graph-btn:hover {
  background: var(--bg-hover, #f3f4f6);
  color: var(--text, #111827);
}
.graph-back { width: 28px; height: 28px; padding: 0; justify-content: center; }
.graph-zoom {
  min-width: 42px;
  text-align: center;
  font-size: 12px;
  color: var(--text-tertiary, #6b7280);
  font-variant-numeric: tabular-nums;
}
.graph-canvas {
  position: relative;
  flex: 1;
  min-height: 0;
}
.graph-mask {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-tertiary, #6b7280);
  font-size: 13px;
}
.graph-canvas :deep(.vue-flow__edge-path) {
  stroke-linecap: round;
}
/* Vue Flow 在 nodes 不可选/不可拖时会给节点写内联 pointer-events:none，
   导致节点内收起/展开、批注、详情点击全部无效；预览场景节点不可拖，直接放开点击 */
.graph-canvas :deep(.vue-flow__node) {
  pointer-events: all !important;
}
/* 拖拽调整尺寸的虚线预览框：浮在画布最上层（缩小时也不被便利贴遮挡） */
.gn-resize-ghost {
  position: absolute;
  z-index: 1000;
  box-sizing: border-box;
  border: 1.5px dashed #2563eb;
  border-radius: 10px;
  background: rgba(37, 99, 235, 0.08);
  pointer-events: none;
}
.gn-resize-ghost-tip {
  position: absolute;
  left: 100%;
  top: 100%;
  margin: 6px 0 0 6px;
  padding: 2px 7px;
  border-radius: 6px;
  background: #1f2937;
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.25);
}
</style>
