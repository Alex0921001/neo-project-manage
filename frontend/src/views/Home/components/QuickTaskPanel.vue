<template>
  <div class="qtp-page">
    <!-- 第一行：按钮区（左：已归档 + 状态筛选；右：刷新） -->
    <div ref="toolbarRef" class="qtp-toolbar">
      <div class="qtp-toolbar-left">
        <button class="qtp-tool-btn" :disabled="arranging" title="将全部便签整理为整齐网格" @click="tidyNotes">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
          {{ arranging ? "整理中…" : "一键整理" }}
        </button>
        <button class="qtp-tool-btn" @click="openArchive">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8"/><line x1="10" y1="12" x2="14" y2="12"/></svg>
          已归档<span v-if="archTotal > 0" class="qtp-tool-count">({{ archTotal }})</span>
        </button>
        <select v-model="filter" class="qtp-filter" title="按状态筛选便签">
          <option value="all">全部</option>
          <option value="pending">待完成</option>
          <option value="done">已完成</option>
        </select>
      </div>
      <div class="qtp-toolbar-right">
        <button class="qtp-tool-btn qtp-refresh-btn" title="刷新" :disabled="refreshing" @click="refresh">
          <svg :class="{ 'spin-once': spinOnce }" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" @animationend="spinOnce = false"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
    </div>

    <!-- 第二行：无限画布；空白处拖动平移页面 -->
    <div
      ref="canvasRef"
      class="qtp-canvas"
      :class="{ 'is-panning': panning }"
      @mousedown="onCanvasMouseDown"
      @dragover.prevent
      @drop.prevent
      @contextmenu.prevent
    >
      <div class="qtp-world" :style="worldStyle">
        <QuickStickyNote
          v-for="t in visibleTasks"
          :key="t.id"
          :task="t"
          :autofocus="autofocusId === t.id"
          @activate="onActivate(t)"
          @save-content="onSaveContent(t, $event)"
          @update-layout="onUpdateLayout(t, $event)"
          @add="onAddAdjacent(t)"
          @delete="onDelete(t)"
          @complete="onComplete(t)"
          @archive="onArchive(t)"
          @convert="openConvert(t)"
          @reopen="onReopen(t)"
          @update-color="onUpdateColor(t, $event)"
          @preview-image="previewSrc = $event"
          @open-project="goProject(t)"
          @autofocus-done="clearAutofocus(t)"
        />
      </div>
      <!-- 空态：没有数据时按项目管理页面的缺省状态给出新建入口 -->
      <div v-if="showEmpty" class="qtp-empty">
        <div class="qtp-empty-icon">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>
        </div>
        <div class="qtp-empty-title">还没有临时任务</div>
        <div class="qtp-empty-desc">点击下方按钮开始</div>
        <button class="qtp-empty-btn" :disabled="creating" @mousedown.stop @click.stop="createFirstNote">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          {{ creating ? "新建中…" : "新建第一个便签" }}
        </button>
      </div>
      <div v-else-if="loaded && !visibleTasks.length" class="qtp-canvas-empty">
        当前筛选下暂无便签
      </div>
    </div>

    <!-- 转正式任务弹窗 -->
    <FormDialog
      v-model:show="convShow"
      title="转为正式任务"
      :width="480"
      :height="420"
      :form="convForm"
      :rules="convRules"
      :saving="convSaving"
      save-text="确定转正式"
      @update:show="(v) => { if (!v) convShow = false }"
      @cancel="convShow = false"
      @save="doConvert"
    >
      <el-form-item label="目标项目" prop="projectId">
        <el-select v-model="convForm.projectId" filterable placeholder="请选择项目（排除已归档）" style="width: 100%">
          <el-option v-for="p in projectOptions" :key="p.id" :label="p.name" :value="p.id" />
        </el-select>
      </el-form-item>
      <el-form-item label="任务名称" prop="name">
        <el-input v-model="convForm.name" maxlength="200" placeholder="任务名称" />
      </el-form-item>
      <el-form-item label="优先级">
        <el-select v-model="convForm.priority" style="width: 100%">
          <el-option v-for="p in ['P0','P1','P2','P3','P4','P5']" :key="p" :label="p" :value="p" />
        </el-select>
      </el-form-item>
    </FormDialog>

    <!-- 已归档弹窗 -->
    <FloatPanel v-model="archShow" title="已归档的临时任务" :default-width="680" :default-height="540">
      <div class="qtp-arch-body">
        <div class="qtp-searchrow">
          <el-input
            v-model="archKeyword"
            placeholder="按内容模糊搜索…"
            clearable
            :prefix-icon="SearchIcon"
            @input="onArchSearch"
          />
          <button class="qtp-arch-danger" @click="deleteAllArch">删除全部</button>
        </div>
        <div class="qtp-table-wrap">
          <table class="qtp-table">
            <thead>
              <tr><th>内容</th><th>完成时间</th><th>归档时间</th><th>转化去向</th><th>操作</th></tr>
            </thead>
            <tbody>
              <tr v-for="t in archItems" :key="t.id">
                <td class="qtp-c-main"><div class="qtp-arch-rich" v-html="archivedHtml(t)"></div></td>
                <td class="qtp-c-time">{{ fmtTime(t.doneAt) }}</td>
                <td class="qtp-c-time">{{ fmtTime(t.archivedAt) }}</td>
                <td>
                  <span v-if="t.convertedProject" class="qtp-link">→ {{ t.convertedProject }}</span>
                  <span v-else>—</span>
                </td>
                <td>
                  <div class="qtp-arch-actions">
                    <button class="qtp-arch-undo" @click="unarchiveArch(t)">撤销归档</button>
                    <button class="qtp-arch-del" @click="deleteArch(t)">删除</button>
                  </div>
                </td>
              </tr>
              <tr v-if="!archItems.length">
                <td colspan="5" class="qtp-arch-empty">无匹配数据</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="qtp-pager">
          <span class="qtp-arch-total">共 {{ archTotal }} 条（每页 {{ archPageSize }} 条）</span>
          <button :disabled="archPage <= 1" @click="archGo(archPage - 1)">‹</button>
          <button
            v-for="p in archPages"
            :key="p"
            :class="{ cur: p === archPage }"
            @click="archGo(p)"
          >{{ p }}</button>
          <button :disabled="archPage >= archPages" @click="archGo(archPage + 1)">›</button>
        </div>
      </div>
    </FloatPanel>

    <!-- 图片全屏预览 -->
    <Teleport to="body">
      <div v-if="previewSrc" class="qtp-lightbox" @click="previewSrc = ''">
        <img :src="previewSrc" alt="预览图片" />
        <button class="qtp-lightbox-close" title="关闭（Esc）" @click.stop="previewSrc = ''">×</button>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount, nextTick, h } from "vue";
import { ElMessage } from "element-plus";
import { Search as SearchIcon } from "@element-plus/icons-vue";
import {
  listQuickTasks,
  createQuickTask,
  updateQuickTask,
  deleteQuickTask,
  restoreQuickTask,
  archiveQuickTask,
  unarchiveQuickTask,
  convertQuickTask,
  listArchivedQuickTasks,
  deleteArchivedQuickTasks,
  deleteArchivedAll,
} from "../../../api/modules/quickTask.js";
import { listProjects } from "../../../api/modules/project.js";
import { toast } from "../../../toast.js";
import { confirmDialog } from "../../../utils/confirm.js";
import { sanitizeNoteHtml, plainToHtml, packQuickNotes } from "../../../utils/quickNote.js";
import FormDialog from "../../../components/FormDialog.vue";
import FloatPanel from "../../../components/FloatPanel.vue";
import QuickStickyNote from "./QuickStickyNote.vue";

const emit = defineEmits(["open-project", "changed", "count-change"]);

const MIN_W = 220;
const MIN_H = 160;

// ===== 数据 =====
const tasks = ref([]);
// 首次加载完成前不显示空态占位便签，避免未加载时闪一下
const loaded = ref(false);
const filter = ref("all");
const autofocusId = ref("");
const previewSrc = ref("");

function normalizeTask(t) {
  return {
    ...t,
    x: Number.isFinite(Number(t?.x)) ? Number(t.x) : 40,
    y: Number.isFinite(Number(t?.y)) ? Number(t.y) : 40,
    width: Math.max(MIN_W, Number.isFinite(Number(t?.width)) ? Number(t.width) : 340),
    height: Math.max(MIN_H, Number.isFinite(Number(t?.height)) ? Number(t.height) : 260),
    zIndex: Number.isFinite(Number(t?.zIndex)) ? Number(t.zIndex) : 0,
  };
}

const activeList = computed(() => tasks.value.filter((t) => t.status === "active"));
const visibleTasks = computed(() => {
  if (filter.value === "pending") return tasks.value.filter((t) => t.status === "active");
  if (filter.value === "done") return tasks.value.filter((t) => t.status === "done" || t.status === "converted");
  return tasks.value;
});

watch(
  () => activeList.value.length,
  (n) => emit("count-change", n),
  { immediate: true }
);

async function load() {
  const res = await listQuickTasks({}, { silent: true });
  if (res?.ok) tasks.value = (res.data || []).map(normalizeTask);
  loaded.value = true;
}
async function refresh() {
  if (refreshing.value) return;
  refreshing.value = true;
  spinOnce.value = true;
  try {
    await Promise.all([load(), loadArchCount()]);
  } finally {
    refreshing.value = false;
  }
}
const refreshing = ref(false);
const spinOnce = ref(false);

// ===== 画布平移（视口位置本地持久化，刷新后保持上次视角）=====
const PAN_KEY = "neo-pm-quick-canvas-pan";
let savedPan = { x: 0, y: 0 };
try {
  const p = JSON.parse(localStorage.getItem(PAN_KEY) || "null");
  if (p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y))) savedPan = { x: Number(p.x), y: Number(p.y) };
} catch { /* ignore */ }
const pan = reactive(savedPan);
const panning = ref(false);
const canvasRef = ref(null);
const toolbarRef = ref(null);
let panStart = null;
const worldStyle = computed(() => ({ transform: `translate(${pan.x}px, ${pan.y}px)` }));

function blurActiveEditor() {
  const ae = document.activeElement;
  if (ae && ae.isContentEditable) {
    try { ae.blur(); } catch { /* ignore */ }
  }
}
function onCanvasMouseDown(e) {
  if (e.button !== 0) return;
  if (e.target.closest(".qsn")) return;
  blurActiveEditor();
  panning.value = true;
  panStart = { clientX: e.clientX, clientY: e.clientY, x: pan.x, y: pan.y };
  window.addEventListener("mousemove", onPanMove);
  window.addEventListener("mouseup", onPanUp);
}
function onPanMove(e) {
  if (!panStart) return;
  pan.x = panStart.x + (e.clientX - panStart.clientX);
  pan.y = panStart.y + (e.clientY - panStart.clientY);
}
function savePan() {
  try { localStorage.setItem(PAN_KEY, JSON.stringify({ x: Math.round(pan.x), y: Math.round(pan.y) })); } catch { /* ignore */ }
}
function onPanUp() {
  panStart = null;
  panning.value = false;
  window.removeEventListener("mousemove", onPanMove);
  window.removeEventListener("mouseup", onPanUp);
  savePan();
}

function maxZ() {
  return tasks.value.reduce((m, t) => Math.max(m, Number(t.zIndex) || 0), 0);
}
function ensureInView(note) {
  const canvas = canvasRef.value;
  if (!canvas) return;
  const cw = canvas.clientWidth;
  const ch = canvas.clientHeight;
  const margin = 20;
  const left = note.x + pan.x;
  const top = note.y + pan.y;
  if (left < margin) pan.x += margin - left;
  else if (left + note.width > cw - margin) pan.x -= left + note.width - (cw - margin);
  if (top < margin) pan.y += margin - top;
  else if (top + note.height > ch - margin) pan.y -= top + note.height - (ch - margin);
}

// ===== 便签操作 =====
// ===== 一键整理：按创建顺序把全部便签排成不重叠网格，重置视口并落库 =====
const arranging = ref(false);
async function tidyNotes() {
  if (arranging.value) return;
  if (!tasks.value.length) return;
  arranging.value = true;
  try {
    // 初始位置对齐工具条：「一键整理」按钮到左边/上边的距离 = 工具条左右、上内边距
    const tbStyle = toolbarRef.value ? getComputedStyle(toolbarRef.value) : null;
    const marginLeft = Math.round(parseFloat(tbStyle?.paddingLeft) || 20);
    const marginTop = Math.round(parseFloat(tbStyle?.paddingTop) || 12);
    const packed = packQuickNotes(tasks.value, canvasRef.value?.clientWidth || 1200, { marginLeft, marginTop });
    const byId = new Map(tasks.value.map((t) => [t.id, t]));
    for (const p of packed) {
      const t = byId.get(p.id);
      if (!t) continue;
      t.x = p.x;
      t.y = p.y;
      t.zIndex = p.zIndex;
    }
    pan.x = 0;
    pan.y = 0;
    savePan();
    const results = await Promise.all(
      packed.map((p) => updateQuickTask(p.id, { x: p.x, y: p.y, zIndex: p.zIndex }, { silent: true }))
    );
    const failed = results.filter((r) => !r?.ok);
    if (failed.length) {
      toast(`已整理 ${packed.length - failed.length} 张，${failed.length} 张保存失败`, "warn");
      await load();
    }
  } finally {
    arranging.value = false;
  }
}

async function onActivate(task) {
  const othersMax = tasks.value.reduce((m, t) => (t.id === task.id ? m : Math.max(m, Number(t.zIndex) || 0)), 0);
  if ((Number(task.zIndex) || 0) > othersMax) return;
  const z = Math.max(othersMax, Number(task.zIndex) || 0) + 1;
  task.zIndex = z;
  const res = await updateQuickTask(task.id, { zIndex: z }, { silent: true });
  if (!res?.ok) toast(res?.error || "层级保存失败", "error");
}

// 便签内容保存中的请求：完成/归档/转正式前先等待落库，避免刚输入的内容丢失
const saveChains = new Map();
function flushTaskSave(taskId) {
  const p = saveChains.get(taskId);
  return p ? p.catch(() => {}) : Promise.resolve();
}
function onSaveContent(task, payload) {
  const prev = { content: task.content, contentHtml: task.contentHtml };
  task.content = payload.content;
  task.contentHtml = payload.contentHtml;
  const p = updateQuickTask(
    task.id,
    { content: payload.content, contentHtml: payload.contentHtml },
    { silent: true }
  ).then((res) => {
    if (!res?.ok) {
      task.content = prev.content;
      task.contentHtml = prev.contentHtml;
      toast(res?.error || "保存失败", "error");
    }
  });
  saveChains.set(task.id, p);
  p.finally(() => {
    if (saveChains.get(task.id) === p) saveChains.delete(task.id);
  });
}

async function onUpdateColor(task, color) {
  const prev = task.color || "";
  task.color = color;
  const res = await updateQuickTask(task.id, { color }, { silent: true });
  if (!res?.ok) {
    task.color = prev;
    toast(res?.error || "颜色保存失败", "error");
  }
}

async function onUpdateLayout(task, patch) {
  Object.assign(task, patch);
  const res = await updateQuickTask(task.id, patch, { silent: true });
  if (!res?.ok) {
    toast(res?.error || "位置保存失败", "error");
    load();
  }
}

async function onAddAdjacent(task) {
  const canvas = canvasRef.value;
  const cw = canvas?.clientWidth || 1200;
  const ch = canvas?.clientHeight || 800;
  const gap = 16;
  const leftSpace = task.x + pan.x;
  const rightSpace = cw - (task.x + task.width + pan.x);
  let nx;
  const fitsRight = rightSpace >= task.width + gap;
  const fitsLeft = leftSpace >= task.width + gap;
  if (fitsRight && (!fitsLeft || rightSpace >= leftSpace)) nx = task.x + task.width + gap;
  else if (fitsLeft) nx = task.x - gap - task.width;
  else if (rightSpace >= leftSpace) nx = task.x + task.width + gap;
  else nx = task.x - gap - task.width;

  const z = maxZ() + 1;
  const res = await createQuickTask(
    {
      content: "",
      contentHtml: "",
      x: nx,
      y: task.y,
      width: task.width,
      height: task.height,
      zIndex: z,
    },
    { silent: true }
  );
  if (!res?.ok) {
    toast(res?.error || "新建便签失败", "error");
    return;
  }
  const note = normalizeTask(res.data);
  tasks.value.push(note);
  ensureInView(note);
  autofocusId.value = note.id;
  emit("changed");
}

// ===== 空态：没有数据时的新建入口（按钮样式对齐项目管理页面缺省状态） =====
const showEmpty = computed(() => loaded.value && tasks.value.length === 0);
const creating = ref(false);

/** 新建第一张便签：落在画布可视区左上角（世界坐标 = 视口坐标 - 平移偏移） */
async function createFirstNote() {
  if (creating.value) return;
  creating.value = true;
  try {
    const res = await createQuickTask(
      {
        content: "",
        contentHtml: "",
        x: Math.round(40 - pan.x),
        y: Math.round(40 - pan.y),
        width: 340,
        height: 260,
        zIndex: maxZ() + 1,
      },
      { silent: true }
    );
    if (!res?.ok) {
      toast(res?.error || "新建便签失败", "error");
      return;
    }
    const note = normalizeTask(res.data);
    tasks.value.push(note);
    autofocusId.value = note.id;
    emit("changed");
  } finally {
    creating.value = false;
  }
}

const undoMsg = ref(null);
let undoBusy = false;

function closeUndoMessage() {
  if (undoMsg.value) {
    try { undoMsg.value.close(); } catch { /* ignore */ }
    undoMsg.value = null;
  }
}

function showUndoMessage(snapshot) {
  closeUndoMessage();
  const msg = ElMessage({
    type: "success",
    duration: 0,
    showClose: true,
    grouping: false,
    onClose: () => { if (undoMsg.value === msg) undoMsg.value = null; },
    message: h("span", { class: "qtp-undo-msg" }, [
      "已删除便利贴，",
      h(
        "a",
        {
          style: "color:var(--el-color-primary);font-weight:600;cursor:pointer;text-decoration:none;",
          onClick: () => undoDelete(snapshot),
        },
        "撤回删除"
      ),
    ]),
  });
  undoMsg.value = msg;
}

async function undoDelete(snapshot) {
  if (undoBusy || !snapshot) return;
  undoBusy = true;
  try {
    const res = await restoreQuickTask(snapshot, { silent: true });
    if (!res?.ok) {
      toast(res?.error || "撤回删除失败", "error");
      return;
    }
    const restored = normalizeTask(res.data);
    if (!tasks.value.some((t) => t.id === restored.id)) {
      tasks.value.push(restored);
      tasks.value.sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
    }
    closeUndoMessage();
    emit("changed");
  } finally {
    undoBusy = false;
  }
}

const deletingIds = new Set();
async function onDelete(task) {
  if (deletingIds.has(task.id)) return;
  deletingIds.add(task.id);
  let snapshot;
  let res;
  try {
    await flushTaskSave(task.id);
    snapshot = JSON.parse(JSON.stringify(task));
    res = await deleteQuickTask(task.id, { silent: true });
  } finally {
    deletingIds.delete(task.id);
  }
  if (res?.ok) {
    tasks.value = tasks.value.filter((t) => t.id !== task.id);
    emit("changed");
    showUndoMessage(snapshot);
  } else {
    toast(res?.error || "删除失败", "error");
  }
}

async function onComplete(task) {
  await flushTaskSave(task.id);
  const res = await updateQuickTask(task.id, { action: "complete" }, { silent: true });
  if (res?.ok) {
    Object.assign(task, normalizeTask(res.data));
    emit("changed");
  } else {
    toast(res?.error || "操作失败", "error");
  }
}
async function onReopen(task) {
  await flushTaskSave(task.id);
  const res = await updateQuickTask(task.id, { action: "reopen" }, { silent: true });
  if (res?.ok) {
    Object.assign(task, normalizeTask(res.data));
    emit("changed");
  } else {
    toast(res?.error || "操作失败", "error");
  }
}
async function onArchive(task) {
  await flushTaskSave(task.id);
  const res = await archiveQuickTask(task.id, { silent: true });
  if (res?.ok) {
    tasks.value = tasks.value.filter((t) => t.id !== task.id);
    await loadArchCount();
    emit("changed");
  } else {
    toast(res?.error || "归档失败", "error");
  }
}

// ===== 转正式任务 =====
const convShow = ref(false);
const convSaving = ref(false);
const convTarget = ref(null);
const convForm = reactive({ projectId: "", name: "", priority: "P3" });
const convRules = {
  projectId: [{ required: true, message: "请选择目标项目", trigger: "change" }],
  name: [{ required: true, message: "请填写任务名称", trigger: "blur" }],
};
const projectOptions = ref([]);

async function openConvert(t) {
  await flushTaskSave(t.id);
  convTarget.value = t;
  convForm.name = t.content || "";
  convForm.projectId = "";
  convForm.priority = "P3";
  convShow.value = true;
  const res = await listProjects();
  if (res?.ok) {
    projectOptions.value = (res.data || []).filter((p) => !p.archived);
  }
}
async function doConvert() {
  convSaving.value = true;
  try {
    const res = await convertQuickTask(convTarget.value.id, {
      projectId: convForm.projectId,
      name: convForm.name,
      priority: convForm.priority,
    });
    if (res?.ok) {
      convShow.value = false;
      const updated = normalizeTask(res.data.quickTask);
      const idx = tasks.value.findIndex((t) => t.id === updated.id);
      if (idx >= 0) tasks.value[idx] = updated;
      else await load();
      emit("changed");
    } else {
      toast(res?.error || "转化失败", "error");
    }
  } finally {
    convSaving.value = false;
  }
}
function goProject(t) {
  if (t.convertedProjectId) emit("open-project", t.convertedProjectId);
}
function clearAutofocus(t) {
  if (autofocusId.value === t.id) autofocusId.value = "";
}

// ===== 已归档弹窗 =====
const archShow = ref(false);
const archItems = ref([]);
const archTotal = ref(0);
const archPage = ref(1);
const archPageSize = 5;
const archKeyword = ref("");
let archTimer = null;

const archPages = computed(() => Math.max(1, Math.ceil(archTotal.value / archPageSize)));

function fmtTime(iso) {
  if (!iso) return "—";
  return iso.slice(0, 16).replace("T", " ");
}
function archivedHtml(t) {
  const rich = sanitizeNoteHtml(t?.contentHtml || "");
  if (rich) return rich;
  if (!t?.content) return '<span class="qtp-arch-blank">（空白）</span>';
  return plainToHtml(t.content || "");
}
function loadArchCount() {
  return listArchivedQuickTasks({ page: 1, pageSize: 1 }, { silent: true }).then((res) => {
    if (res?.ok) archTotal.value = res.data.total || 0;
  });
}
async function loadArchived() {
  const res = await listArchivedQuickTasks({
    page: archPage.value,
    pageSize: archPageSize,
    keyword: archKeyword.value.trim(),
  }, { silent: true });
  if (res?.ok) {
    archItems.value = res.data.items || [];
    archTotal.value = res.data.total || 0;
  }
}
function openArchive() {
  archShow.value = true;
  archPage.value = 1;
  archKeyword.value = "";
  loadArchived();
}
function onArchSearch() {
  clearTimeout(archTimer);
  archTimer = setTimeout(() => {
    archPage.value = 1;
    loadArchived();
  }, 250);
}
function archGo(p) {
  archPage.value = p;
  loadArchived();
}
async function unarchiveArch(t) {
  const res = await unarchiveQuickTask(t.id, { silent: true });
  if (!res?.ok) {
    toast(res?.error || "撤销归档失败", "error");
    return;
  }
  await Promise.all([loadArchived(), loadArchCount(), load()]);
  emit("changed");
}

async function deleteArch(t) {
  const ok = await confirmDialog({ message: "确认删除该条归档？", confirmText: "确认删除" });
  if (!ok) return;
  const res = await deleteArchivedQuickTasks({ id: t.id }, { silent: true });
  if (res?.ok) await loadArchived();
  else toast(res?.error || "删除失败", "error");
}
async function deleteAllArch() {
  if (!archTotal.value) { toast("没有可删除的数据", "error"); return; }
  const ok = await confirmDialog({ message: `确认删除全部 ${archTotal.value} 条归档？`, confirmText: "确认删除" });
  if (!ok) return;
  const res = await deleteArchivedAll({}, { silent: true });
  if (res?.ok) {
    archPage.value = 1;
    await loadArchived();
  } else {
    toast(res?.error || "删除失败", "error");
  }
}

function onKeydown(e) {
  if (e.key === "Escape" && previewSrc.value) previewSrc.value = "";
}

onMounted(() => {
  document.addEventListener("keydown", onKeydown);
  load();
  loadArchCount();
});
onBeforeUnmount(() => {
  closeUndoMessage();
  document.removeEventListener("keydown", onKeydown);
  clearTimeout(archTimer);
  window.removeEventListener("mousemove", onPanMove);
  window.removeEventListener("mouseup", onPanUp);
});

defineExpose({ load, refresh });
</script>

<style scoped>
.qtp-page {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--bg);
}
/* 第一行按钮区 */
.qtp-toolbar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 20px 10px;
}
.qtp-toolbar-left {
  display: flex;
  align-items: center;
  gap: 8px;
}
.qtp-toolbar-right { display: flex; align-items: center; gap: 8px; }
.qtp-tool-btn {
  height: 30px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 11px;
  border: 1px solid var(--border-light);
  border-radius: 7px;
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: 12.5px;
  font-family: inherit;
  cursor: pointer;
  transition: all 140ms ease;
}
.qtp-tool-btn:hover {
  color: var(--text);
  border-color: var(--border);
  background: var(--bg-hover);
}
.qtp-tool-btn:disabled { opacity: 0.55; cursor: default; }
.qtp-tool-count { color: var(--accent-warm-hover); font-weight: 600; }
.qtp-filter {
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--border-light);
  border-radius: 7px;
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: 12.5px;
  font-family: inherit;
  outline: none;
  cursor: pointer;
}
.qtp-filter:focus { border-color: var(--text-tertiary); }
.qtp-refresh-btn { width: 30px; padding: 0; justify-content: center; }
.qtp-refresh-btn .spin-once { animation: qtp-spin 0.5s cubic-bezier(0.4, 0, 0.2, 1) 1; }
@keyframes qtp-spin { to { transform: rotate(360deg); } }

/* 第二行：无限画布 */
.qtp-canvas {
  flex: 1;
  min-height: 0;
  position: relative;
  overflow: hidden;
  cursor: grab;
  user-select: none;
  background: var(--bg);
  touch-action: none;
}
.qtp-canvas.is-panning { cursor: grabbing; }
.qtp-world {
  position: absolute;
  left: 0;
  top: 0;
  width: 0;
  height: 0;
  will-change: transform;
}
.qtp-canvas-empty {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-tertiary);
  font-size: 13px;
  pointer-events: none;
}
/* 空态缺省：与项目管理页面一致（圆形图标 + 标题 + 描述 + 主按钮） */
.qtp-empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 80px 20px;
  color: #6b7280;
  pointer-events: none;
}
.qtp-empty-icon {
  width: 80px;
  height: 80px;
  border-radius: 50%;
  background: #f3f4f6;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #9ca3af;
  margin-bottom: 16px;
}
.qtp-empty-title {
  font-size: 15px;
  font-weight: 600;
  color: #1f2937;
  margin-bottom: 4px;
}
.qtp-empty-desc {
  font-size: 13px;
  color: #9ca3af;
  margin-bottom: 16px;
}
.qtp-empty-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 7px 14px;
  background: var(--text);
  color: #fff;
  border: 1px solid var(--text);
  border-radius: var(--radius-md);
  font-size: 12px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  transition: all var(--duration-fast) var(--ease-out);
  box-shadow: var(--shadow-sm);
  pointer-events: auto;
}
.qtp-empty-btn:hover {
  background: var(--accent-hover);
  border-color: var(--accent-hover);
  box-shadow: var(--shadow-md);
}
.qtp-empty-btn:disabled { opacity: 0.6; cursor: default; }

/* 转正式任务弹窗沿用原样式 */
/* 已归档弹窗 */
.qtp-arch-body {
  height: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  padding: 14px;
  gap: 10px;
}
.qtp-searchrow { display: flex; align-items: center; gap: 8px; }
.qtp-arch-danger {
  flex: 0 0 auto;
  height: 30px;
  min-width: 80px;
  padding: 0 14px;
  white-space: nowrap;
  border: 1px solid #e7c6c6;
  border-radius: 6px;
  background: #fff;
  color: #b33a3a;
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
}
.qtp-arch-danger:hover { background: #fdecec; }
.qtp-table-wrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
  border: 1px solid var(--border-light);
  border-radius: 6px;
}
.qtp-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.qtp-table thead th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--bg-hover);
  text-align: left;
  font-weight: 600;
  color: var(--text-secondary);
  padding: 7px 10px;
  border-bottom: 1px solid var(--border-light);
  white-space: nowrap;
}
.qtp-table tbody td {
  padding: 7px 10px;
  border-bottom: 1px solid var(--border-light);
  vertical-align: top;
}
.qtp-table tbody tr:last-child td { border-bottom: none; }
.qtp-c-main { max-width: 280px; }
.qtp-arch-rich { font-size: 12.5px; line-height: 1.5; color: var(--text); word-break: break-word; }
.qtp-arch-rich :deep(img) { max-width: 88px; max-height: 64px; border-radius: 3px; vertical-align: middle; margin: 1px; }
.qtp-arch-rich :deep(p), .qtp-arch-rich :deep(div) { margin: 0 0 2px; }
.qtp-arch-rich :deep(ul), .qtp-arch-rich :deep(ol) { margin: 2px 0; padding-left: 18px; }
.qtp-arch-blank { color: var(--text-tertiary); }
.qtp-c-time { color: var(--text-tertiary); white-space: nowrap; font-variant-numeric: tabular-nums; }
.qtp-link { color: #537d96; }
.qtp-arch-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
}
.qtp-arch-undo {
  border: none;
  background: transparent;
  color: #537d96;
  font-size: 12px;
  cursor: pointer;
  padding: 0;
  font-family: inherit;
}
.qtp-arch-undo:hover { text-decoration: underline; }
.qtp-arch-del {
  border: none;
  background: transparent;
  color: #b33a3a;
  font-size: 12px;
  cursor: pointer;
  padding: 0;
  font-family: inherit;
}
.qtp-arch-del:hover { text-decoration: underline; }
.qtp-arch-empty { text-align: center; padding: 30px 12px !important; color: var(--text-tertiary); }
.qtp-pager {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  font-size: 12px;
  color: var(--text-secondary);
}
.qtp-arch-total { margin-right: auto; color: var(--text-tertiary); font-size: 11.5px; }
.qtp-pager button {
  min-width: 24px;
  height: 24px;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: 12px;
  cursor: pointer;
}
.qtp-pager button.cur { border-color: var(--accent-warm); color: var(--accent-warm-hover); font-weight: 700; }
.qtp-pager button:disabled { opacity: 0.45; cursor: default; }
</style>

<style>
/* 图片全屏预览（Teleport 到 body，需全局样式） */
.qtp-lightbox {
  position: fixed;
  inset: 0;
  z-index: 6000;
  background: rgba(18, 16, 12, 0.86);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: zoom-out;
}
.qtp-lightbox img {
  max-width: 94vw;
  max-height: 92vh;
  object-fit: contain;
  border-radius: 6px;
  box-shadow: 0 12px 48px rgba(0, 0, 0, 0.5);
}
.qtp-lightbox-close {
  position: absolute;
  top: 18px;
  right: 22px;
  width: 34px;
  height: 34px;
  border: none;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
  font-size: 22px;
  line-height: 1;
  cursor: pointer;
}
.qtp-lightbox-close:hover { background: rgba(255, 255, 255, 0.26); }
</style>
