<template>
  <div class="cn-body">
    <!-- 便利贴墙：每行一条；高度由内容撑开，不设固定高度、不出现内部滚动条 -->
    <div class="cn-wall">
      <div v-for="(n, i) in notes" :key="n.id" class="cn-note" :class="`tone-${i % 5}`">
        <div class="cn-ops">
          <button class="cn-op" title="编辑备注" @click="startEdit(n)">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
          </button>
          <button class="cn-op cn-del" title="删除备注" @click="askDelete(n)">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
        <div class="cn-time">{{ fmtTime(n.createdAt) }}</div>

        <!-- 编辑态：富文本编辑器（支持插图） -->
        <div
          v-if="editingId === n.id"
          class="cn-edit"
          @keydown.ctrl.enter.prevent="saveEdit(n)"
          @keydown.meta.enter.prevent="saveEdit(n)"
        >
          <RichEditor v-model="editingText" :project-id="editableProjectId" placeholder="编辑备注…" />
          <div class="cn-edit-ops">
            <button class="cn-mini" @click="cancelEdit">取消</button>
            <button class="cn-mini primary" @click="saveEdit(n)">保存</button>
          </div>
        </div>

        <!-- 展示态：富文本 HTML（服务端已清洗）；老纯文本由 formatDescription 转成安全 HTML。点右上角铅笔进入编辑 -->
        <div
          v-else
          class="cn-content rich-view"
          v-html="formatDescription(n.content)"
          @click="onRichClick"
        ></div>
      </div>

      <div v-if="!loading && notes.length === 0" class="cn-empty">还没有备注，在下方写一条吧</div>
    </div>

    <!-- 图片点击放大 -->
    <teleport to="body">
      <el-image-viewer v-if="viewerVisible" :url-list="[viewerSrc]" @close="viewerVisible = false" />
    </teleport>

    <!-- 拖动手柄：上下拖动调节输入区高度，展示区自动伸缩 -->
    <div
      class="cn-splitter"
      :class="{ dragging: resizing }"
      role="separator"
      aria-orientation="horizontal"
      title="拖动调节输入区高度（双击恢复默认）"
      tabindex="0"
      @pointerdown="onSplitterDown"
      @dblclick="resetComposerHeight"
      @keydown.up.prevent="nudgeComposer(-20)"
      @keydown.down.prevent="nudgeComposer(20)"
    ></div>

    <!-- 底部输入：富文本（支持插图），无提交按钮，Ctrl+Enter 提交；高度可拖动 -->
    <div
      class="cn-composer"
      :style="{ height: composerHeight + 'px' }"
      @keydown.ctrl.enter.prevent="submit"
      @keydown.meta.enter.prevent="submit"
    >
      <RichEditor
        v-model="draft"
        :project-id="editableProjectId"
        placeholder="写点什么…（支持插图，Ctrl+Enter 提交）"
      />
      <div class="cn-hint">Ctrl + Enter 提交</div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onBeforeUnmount } from "vue";
import { listCustomerNotes, createCustomerNote, updateCustomerNote, deleteCustomerNote } from "../../../api/modules/customer.js";
import { toast } from "../../../toast.js";
import { confirmDialog } from "../../../utils/confirm.js";
import { formatDescription, normalizeRichText } from "../../../utils/text.js";
import { useRichImagePreview } from "../../../utils/richImagePreview.js";
import { createRichEditor } from "../../../utils/asyncEditor.js";

const RichEditor = createRichEditor();
const { viewerVisible, viewerSrc, onRichClick } = useRichImagePreview();

const props = defineProps({
  customer: { type: Object, default: null },
});
const emit = defineEmits(["count-change"]);

// RichEditor 的插图按钮由 projectId 是否非空决定是否启用；客户场景传客户 id 解锁插图
const editableProjectId = computed(() => props.customer?.id || "");

// ===== 输入区高度（可拖动，记住上次高度）=====
const COMPOSER_DEFAULT = 200;
const COMPOSER_MIN = 140;
const COMPOSER_MAX = 520;
const COMPOSER_KEY = "neo-pm:customer-notes-composer-height";

function loadComposerHeight() {
  try {
    const v = Number(localStorage.getItem(COMPOSER_KEY));
    if (Number.isFinite(v) && v >= COMPOSER_MIN) return Math.min(v, COMPOSER_MAX);
  } catch { /* 存储不可用时用默认值 */ }
  return COMPOSER_DEFAULT;
}
const composerHeight = ref(loadComposerHeight());
const resizing = ref(false);
let dragStartY = 0;
let dragStartH = 0;

function clampHeight(h) {
  return Math.min(COMPOSER_MAX, Math.max(COMPOSER_MIN, Math.round(h)));
}
function persistComposerHeight() {
  try { localStorage.setItem(COMPOSER_KEY, String(composerHeight.value)); } catch { /* 忽略 */ }
}
function onSplitterDown(e) {
  if (e.button !== undefined && e.button !== 0) return;
  resizing.value = true;
  dragStartY = e.clientY;
  dragStartH = composerHeight.value;
  window.addEventListener("pointermove", onSplitterMove);
  window.addEventListener("pointerup", onSplitterUp);
  window.addEventListener("pointercancel", onSplitterUp);
  document.body.style.userSelect = "none";
  document.body.style.cursor = "row-resize";
  e.preventDefault();
}
function onSplitterMove(e) {
  // 上拖变大、下拖变小（输入区在底部，高度与指针位移反向）
  composerHeight.value = clampHeight(dragStartH - (e.clientY - dragStartY));
}
function onSplitterUp() {
  resizing.value = false;
  window.removeEventListener("pointermove", onSplitterMove);
  window.removeEventListener("pointerup", onSplitterUp);
  window.removeEventListener("pointercancel", onSplitterUp);
  document.body.style.userSelect = "";
  document.body.style.cursor = "";
  persistComposerHeight();
}
function nudgeComposer(delta) {
  composerHeight.value = clampHeight(composerHeight.value + delta);
  persistComposerHeight();
}
function resetComposerHeight() {
  composerHeight.value = COMPOSER_DEFAULT;
  persistComposerHeight();
}
// 拖动中卸载（关弹窗）：清掉全局监听，避免泄漏
onBeforeUnmount(() => {
  window.removeEventListener("pointermove", onSplitterMove);
  window.removeEventListener("pointerup", onSplitterUp);
  window.removeEventListener("pointercancel", onSplitterUp);
  document.body.style.userSelect = "";
  document.body.style.cursor = "";
});

const notes = ref([]);
const loading = ref(false);
const draft = ref("");
const submitting = ref(false);
const editingId = ref(null);
const editingText = ref("");

async function load() {
  const id = props.customer?.id;
  if (!id) return;
  loading.value = true;
  try {
    const res = await listCustomerNotes(id);
    if (res?.ok) {
      notes.value = res.data || [];
      emit("count-change", { customerId: id, count: notes.value.length });
    } else {
      notes.value = [];
      toast(res?.error || "加载备注失败", "error");
    }
  } finally {
    loading.value = false;
  }
}

// 面板随客户挂载/切换自动加载（弹窗内无需外部驱动）
watch(
  () => props.customer?.id,
  (id) => {
    if (!id) return;
    draft.value = "";
    editingId.value = null;
    editingText.value = "";
    notes.value = [];
    load();
  },
  { immediate: true }
);

/** 提交：富文本内容，只校验有实质内容（纯图片也可提交） */
async function submit() {
  if (submitting.value) return;
  const content = normalizeRichText(draft.value);
  if (!content) return;
  submitting.value = true;
  try {
    const res = await createCustomerNote(props.customer.id, { content }, { silent: true });
    if (res?.ok) {
      draft.value = "";
      await load();
    } else {
      toast(res?.error || "添加失败", "error");
    }
  } finally {
    submitting.value = false;
  }
}

/** 进入编辑：由右上角铅笔按钮触发；老纯文本先转成安全 HTML，避免换行在编辑器里被吞 */
function startEdit(n) {
  editingId.value = n.id;
  editingText.value = formatDescription(n.content);
}
function cancelEdit() {
  editingId.value = null;
  editingText.value = "";
}
async function saveEdit(n) {
  if (submitting.value) return;
  const content = normalizeRichText(editingText.value);
  if (!content) return toast("备注内容不能为空", "error");
  submitting.value = true;
  try {
    const res = await updateCustomerNote(props.customer.id, n.id, { content }, { silent: true });
    if (res?.ok) {
      cancelEdit();
      await load();
    } else {
      toast(res?.error || "保存失败", "error");
    }
  } finally {
    submitting.value = false;
  }
}

/** 删除：二次确认 */
async function askDelete(n) {
  const ok = await confirmDialog({
    message: "确认删除这条备注？删除后不可恢复。",
    confirmText: "确认删除",
  });
  if (!ok) return;
  const res = await deleteCustomerNote(props.customer.id, n.id, { silent: true });
  if (res?.ok) {
    toast("已删除");
    await load();
  } else {
    toast(res?.error || "删除失败", "error");
  }
}

function fmtTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16).replace("T", " ");
  const p = (x) => String(x).padStart(2, "0");
  return `${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
</script>

<style scoped>
.cn-body {
  height: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  padding: 12px 14px;
}
/* 单列便利贴墙：每条独占一行，列表整体滚动由弹窗承担 */
.cn-wall {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 2px;
}

/* 便利贴：不设固定高度，高度随内容撑开 */
.cn-note {
  position: relative;
  padding: 10px 12px 14px;
  border-radius: 6px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08), 0 6px 16px rgba(0, 0, 0, 0.04);
  display: flex;
  flex-direction: column;
}
/* 淡色系：与插件的纸感风格一致，不抢内容 */
.tone-0 { background: #fff9e6; }
.tone-1 { background: #fdf3ef; }
.tone-2 { background: #f0f7f4; }
.tone-3 { background: #f2f4fb; }
.tone-4 { background: #fbf2f6; }

.cn-time {
  font-size: 10.5px;
  color: rgba(0, 0, 0, 0.38);
  font-variant-numeric: tabular-nums;
  padding-right: 46px;
}
/* 右上角操作区：编辑（铅笔）在左，删除在右；悬停显示 */
.cn-ops {
  position: absolute;
  top: 6px;
  right: 6px;
  display: flex;
  gap: 2px;
  opacity: 0;
  transition: opacity var(--duration-fast) var(--ease-out);
}
.cn-note:hover .cn-ops,
.cn-note:focus-within .cn-ops { opacity: 1; }
.cn-op {
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: rgba(0, 0, 0, 0.3);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: all var(--duration-fast) var(--ease-out);
}
.cn-op:hover { background: rgba(0, 0, 0, 0.06); color: var(--accent); }
.cn-del:hover { background: rgba(0, 0, 0, 0.06); color: var(--danger); }

/* 富文本展示：不限制高度、不出现内部滚动条（长内容由便利贴撑开） */
.cn-content {
  margin-top: 6px;
  font-size: 12.5px;
  line-height: 1.6;
  color: #2b2b2b;
}
.cn-content :deep(img) { cursor: zoom-in; }

.cn-edit { margin-top: 6px; display: flex; flex-direction: column; }
.cn-edit :deep(.rich-content) { min-height: 150px; }
.cn-edit :deep(.ProseMirror) { min-height: 120px; }
.cn-edit-ops { display: flex; gap: 6px; justify-content: flex-end; margin-top: 6px; }
.cn-mini {
  padding: 3px 10px;
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.8);
  font-size: 11.5px;
  cursor: pointer;
  color: var(--text-secondary);
}
.cn-mini.primary { background: var(--accent); border-color: var(--accent); color: #fff; }

.cn-empty {
  padding: 40px;
  text-align: center;
  font-size: 12px;
  color: var(--text-tertiary);
}

/* 拖动手柄：代替原输入区上分割线，可上下拖动调节输入区高度 */
.cn-splitter {
  flex-shrink: 0;
  height: 12px;
  cursor: row-resize;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
  outline: none;
}
.cn-splitter::before {
  content: "";
  width: 100%;
  height: 1px;
  background: var(--border-light);
}
.cn-splitter::after {
  content: "";
  position: absolute;
  width: 44px;
  height: 4px;
  border-radius: 3px;
  background: var(--border-light);
  transition: background var(--duration-fast) var(--ease-out), opacity var(--duration-fast) var(--ease-out);
}
.cn-splitter:hover::after,
.cn-splitter.dragging::after,
.cn-splitter:focus-visible::after {
  background: var(--accent);
}

/* 底部输入：富文本编辑器；高度由拖动手柄控制（默认偏小，把空间让给便利贴墙） */
.cn-composer {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  padding-top: 2px;
}
.cn-composer :deep(.rich-editor) {
  flex: 1;
  min-height: 0;
}
.cn-composer :deep(.rich-content) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
.cn-composer :deep(.ProseMirror) {
  min-height: 40px;
}
.cn-hint {
  flex-shrink: 0;
  margin-top: 6px;
  text-align: right;
  font-size: 11px;
  color: var(--text-tertiary);
}
</style>
