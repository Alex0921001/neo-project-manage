<template>
  <div class="graph-overlay">
    <div class="graph-bar">
      <button class="graph-btn graph-back" title="返回项目详情" @click="$emit('close')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
        返回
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
    <div class="graph-canvas">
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
            @annotation="onAnnotation"
            @open="onOpen"
            @open-file="onOpenFile"
          />
        </template>
      </VueFlow>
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
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, nextTick, onMounted, onBeforeUnmount } from "vue";
import { VueFlow, useVueFlow } from "@vue-flow/core";
import "@vue-flow/core/dist/style.css";
import "@vue-flow/core/dist/theme-default.css";
import GraphNode from "./graph/GraphNode.vue";
import AnnotationManagerModal from "./AnnotationManagerModal.vue";
import RequirementModal from "./RequirementModal.vue";
import PlanModal from "./PlanModal.vue";
import { getProjectGraph } from "../../../api/modules/graph.js";
import { openFile as openFileApi } from "../../../api/modules/file.js";
import { formatDescription } from "../../../utils/text.js";
import { toast } from "../../../toast.js";

const props = defineProps({
  projectId: { type: String, required: true },
});
const emit = defineEmits(["close", "jump", "changed"]);

// 画布 store id：父组件与 VueFlow 必须用同一个 id，否则 useVueFlow() 会各自建一个 store，缩放/适应画布全部失效
const GRAPH_FLOW_ID = "project-graph-preview";
const { zoomIn, zoomOut, fitView, viewport } = useVueFlow(GRAPH_FLOW_ID);

const loading = ref(true);
const errorText = ref("");
const graph = ref(null);
const nodes = ref([]);
const edges = ref([]);
const collapsed = reactive(new Set());
const collapsedTick = ref(0);

const zoomPercent = computed(() => Math.round(((viewport && viewport.value && viewport.value.zoom) || 1) * 100));

// 六类分支定义（顺序与项目详情 tab 一致：任务 需求 方案 验证 备注 文件）
const CATS = [
  { key: "tasks", label: "任务", color: "#2563eb", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 12l2 2 4-4"/></svg>' },
  { key: "requirements", label: "需求", color: "#7c3aed", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>' },
  { key: "plans", label: "方案", color: "#d97706", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/></svg>' },
  { key: "verification", label: "验证", color: "#059669", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3 8-8"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>' },
  { key: "notes", label: "备注", color: "#ca8a04", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>' },
  { key: "files", label: "文件", color: "#475569", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>' },
];
const CAT_COLOR = Object.fromEntries(CATS.map((c) => [c.key, c.color]));

// ===== 备注卡片高度测量（内容不定高，先量后布局） =====
let noteProbe = null;
function measureNoteHeight(html) {
  if (typeof document === "undefined") return 80;
  if (!noteProbe) {
    noteProbe = document.createElement("div");
    noteProbe.className = "gn-note-content rich-view graph-note-probe";
    document.body.appendChild(noteProbe);
  }
  noteProbe.innerHTML = html;
  const h = noteProbe.offsetHeight + 24; // 上下 padding 10*2 + 边框
  return Math.max(72, Math.min(h, 640));
}

function countTasks(list) {
  return (list || []).reduce((n, t) => n + 1 + countTasks(t.subtasks), 0);
}

// ===== 构建布局树（项目 → 6 分类 → 各条目；任务按任务树多层） =====
function buildTree(g) {
  const taskNode = (t) => {
    const hasDesc = !!(t.description && String(t.description).trim());
    return {
      id: `task-${t.id}`,
      kind: "task",
      w: 240,
      h: hasDesc ? 76 : 40,
      data: {
        kind: "task",
        id: t.id,
        name: t.name,
        description: t.description || "",
        done: !!t.done,
        isMilestone: !!t.isMilestone,
        annotationCount: t.annotationCount || 0,
        pendingAnnotationCount: t.pendingAnnotationCount || 0,
      },
      children: (t.subtasks || []).map(taskNode),
    };
  };
  const childrenOf = {
    tasks: (g.tasks || []).map(taskNode),
    requirements: (g.requirements || []).map((r) => ({
      id: `req-${r.id}`, kind: "requirement", w: 240, h: 34,
      data: { kind: "requirement", id: r.id, name: r.name, status: r.status },
      children: [],
    })),
    plans: (g.plans || []).map((p) => ({
      id: `plan-${p.id}`, kind: "plan", w: 240, h: 34,
      data: { kind: "plan", id: p.id, title: p.title, status: p.status },
      children: [],
    })),
    verification: (g.verifications || []).map((v) => ({
      id: `ver-${v.id}`, kind: "verification", w: 240, h: 34,
      data: { kind: "verification", id: v.id, name: v.name, progress: v.progress || { done: 0, total: 0 } },
      children: [],
    })),
    notes: (g.notes || []).map((n) => {
      const html = formatDescription(n.content || "");
      return {
        id: `note-${n.id}`, kind: "note", w: 360, h: measureNoteHeight(html),
        data: { kind: "note", id: n.id, contentHtml: html },
        children: [],
      };
    }),
    files: (g.files || []).map((f) => ({
      id: `file-${f.id}`, kind: "file", w: 240, h: 34,
      data: { kind: "file", id: f.id, name: f.name, ext: f.ext || "", path: f.path || "" },
      children: [],
    })),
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
      w: 170,
      h: 42,
      data: { kind: "category", key: c.key, label: c.label, color: c.color, svg: c.svg, count: counts[c.key], collapsed: isCollapsed },
      children: isCollapsed ? [] : childrenOf[c.key],
    };
  });
  return {
    id: "root",
    kind: "project",
    w: 190,
    h: 48,
    data: { kind: "project", name: g.project?.name || "", displayStatus: g.project?.displayStatus || "" },
    children: branchNodes,
  };
}

// ===== 横向树形布局（自写 tidy：叶子按序排 y，父节点居中对齐子级跨度） =====
function computeLayout() {
  if (!graph.value) return;
  const root = buildTree(graph.value);
  const colW = [];
  (function walk(n, d) {
    colW[d] = Math.max(colW[d] || 0, n.w);
    for (const c of n.children) walk(c, d + 1);
  })(root, 0);
  const colX = [];
  let x = 0;
  for (let d = 0; d < colW.length; d += 1) {
    colX[d] = x;
    x += colW[d] + 64;
  }
  const GAP_Y = 18;
  const pos = new Map();
  let cursorY = 0;
  (function place(n, d) {
    if (!n.children.length) {
      pos.set(n.id, { x: colX[d], y: cursorY });
      cursorY += n.h + GAP_Y;
    } else {
      const start = cursorY;
      for (const c of n.children) place(c, d + 1);
      const end = cursorY - GAP_Y;
      pos.set(n.id, { x: colX[d], y: (start + end) / 2 - n.h / 2 });
    }
  })(root, 0);

  const outNodes = [];
  const outEdges = [];
  (function out(n, parent) {
    const p = pos.get(n.id);
    outNodes.push({
      id: n.id,
      type: "graph",
      position: { x: p.x, y: p.y },
      data: n.data,
      style: { width: `${n.w}px` },
      draggable: false,
      connectable: false,
      selectable: false,
    });
    if (parent) {
      outEdges.push({
        id: `${parent}->${n.id}`,
        source: parent,
        target: n.id,
        type: "default",
        class: "gedge",
        style: { stroke: edgeColor(n.kind), strokeWidth: 1.4, opacity: 0.75 },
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
  if (kind === "requirement") return "#7c3aed";
  if (kind === "plan") return "#d97706";
  if (kind === "verification") return "#059669";
  if (kind === "note") return "#ca8a04";
  if (kind === "file") return "#475569";
  return "#cbd5e1";
}

watch(collapsedTick, () => computeLayout());

// ===== 数据加载 =====
let fitTimer = null;
async function loadGraph(initial = false) {
  if (!props.projectId) return;
  if (initial) loading.value = true;
  const res = await getProjectGraph(props.projectId, { silent: true });
  if (initial) loading.value = false;
  if (!res?.ok) {
    errorText.value = res?.error || "加载导图数据失败";
    return;
  }
  errorText.value = "";
  graph.value = res.data;
  computeLayout();
  if (initial) {
    await nextTick();
    if (fitTimer) clearTimeout(fitTimer);
    fitTimer = setTimeout(() => { doFit(); }, 80);
  }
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
function onAnnotation(data) {
  annotTaskId.value = data.id;
  annotShow.value = true;
}

const reqShow = ref(false);
const reqId = ref(null);
const planShow = ref(false);
const planId = ref(null);
function onOpen(data) {
  if (data.kind === "requirement") {
    reqId.value = data.id;
    reqShow.value = true;
  } else if (data.kind === "plan") {
    planId.value = data.id;
    planShow.value = true;
  } else if (data.kind === "verification") {
    emit("jump", { type: "verification", refId: data.id });
  }
}

async function onOpenFile(data) {
  if (!data.path) { toast("无文件路径", "error"); return; }
  const res = await openFileApi(data.path);
  if (!res?.ok) toast(res?.error || "打开文件失败", "error");
}

function onToggle(data) {
  const id = `cat-${data.key}`;
  if (collapsed.has(id)) collapsed.delete(id);
  else collapsed.add(id);
  collapsedTick.value += 1;
}

function expandAll() {
  collapsed.clear();
  collapsedTick.value += 1;
  nextTick(() => setTimeout(doFit, 40));
}

function collapseAll() {
  collapsed.clear();
  for (const c of CATS) collapsed.add(`cat-${c.key}`);
  collapsedTick.value += 1;
  nextTick(() => setTimeout(doFit, 40));
}

onMounted(() => {
  loadGraph(true);
});
onBeforeUnmount(() => {
  if (fitTimer) clearTimeout(fitTimer);
  if (noteProbe && noteProbe.parentNode) noteProbe.parentNode.removeChild(noteProbe);
  noteProbe = null;
});
</script>

<style scoped>
.graph-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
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
.graph-back { font-weight: 600; }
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
</style>

<style>
/* 备注高度测量探针（不进布局流，仅量高） */
.graph-note-probe {
  position: fixed !important;
  left: -9999px !important;
  top: 0 !important;
  width: 336px;
  box-sizing: border-box;
  visibility: hidden;
  pointer-events: none;
  font-size: 12px;
  line-height: 1.6;
  word-break: break-word;
}
.graph-note-probe img { max-width: 100%; height: auto; }
</style>
