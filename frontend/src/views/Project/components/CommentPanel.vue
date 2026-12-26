<template>
  <div v-show="show" ref="panelEl" class="cp-panel" :style="{ width: panelWidth + 'px' }">
    <!-- 左边缘拖拽柄：左右拖调宽（260~480），双击复位默认 300；宽度 localStorage 跨会话记忆 -->
    <div
      class="cp-resize"
      title="拖拽调整宽度，双击复位"
      @pointerdown="onResizeStart"
      @dblclick="resetWidth"
    ></div>
    <div class="cp-head">
      <div class="cp-title">评论（{{ comments.length }}）</div>
      <button
        v-if="comments.length"
        class="cp-clear"
        title="删除全部评论"
        @click="clearAllComments"
      >全部删除</button>
    </div>
    <div class="cp-list sb-hover" ref="listEl">
      <div v-if="comments.length === 0" class="cp-empty">暂无评论</div>
      <div
        v-for="c in comments"
        :key="c.id"
        class="cp-item"
        :class="{ 'cp-flash': flashId === c.id }"
        :data-comment-id="c.id"
      >
        <template v-if="editingId === c.id">
          <textarea
            v-model="editDraft"
            class="cp-edit-box"
            rows="3"
            @keydown.enter="onEditKeydown"
            @keydown.esc.stop="cancelEdit"
          ></textarea>
          <div class="cp-edit-ops">
            <button class="cp-op" @click="cancelEdit">取消</button>
            <button class="cp-op cp-op-save" :disabled="!editDraft.trim() || saving" @click="saveEdit">保存</button>
          </div>
        </template>
        <template v-else>
          <div class="cp-meta">
            <span>{{ formatTime(c.createdAt) }}</span>
            <span v-if="c.edited" class="cp-edited">已编辑</span>
            <span class="cp-ops">
              <button class="cp-op" title="编辑" @click="startEdit(c)">编辑</button>
              <button class="cp-op cp-op-danger" title="删除" @click="askDelete(c)">删除</button>
            </span>
          </div>
          <!-- 引用块（划词引用）：单行截断，点击定位到正文高亮处；无正文标注的纯文字引用（Agent 添加）灰显不可定位 -->
          <div
            v-if="c.quoteText"
            class="cp-quote"
            :class="{ 'cp-quote-plain': !isLocatable(c) }"
            :title="isLocatable(c) ? c.quoteText : `${c.quoteText}（纯文字引用，无正文标注）`"
            @click="locateQuote(c)"
          >{{ c.quoteText }}</div>
          <div class="cp-body">{{ c.content }}</div>
        </template>
      </div>
    </div>
    <!-- 引用挂起提示：紧贴输入框上方，让用户知道当前输入是针对选中文字的引用评论 -->
    <div v-if="pendingQuote" class="cp-pending">
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
      <span class="cp-pending-text" :title="pendingQuote.text">引用：{{ pendingQuote.text }}</span>
      <button class="cp-pending-cancel" title="取消引用" @click="cancelQuote">×</button>
    </div>
    <!-- 输入区：默认两行高，拖拽上边框调整高度（长内容阅读），提交后复位；Esc 清空 -->
    <div class="cp-input-wrap">
      <div
        class="cp-input-resize"
        title="拖拽调整输入框高度"
        @pointerdown="onInputResizeStart"
      ></div>
      <textarea
        ref="inputEl"
        v-model="draft"
        class="cp-input"
        rows="2"
        placeholder="输入评论，回车发送（Shift + 回车换行）"
        @keydown="onInputKeydown"
      ></textarea>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, nextTick } from "vue";
import { confirmDialog } from "../../../utils/confirm.js";
import { listComments, addComment, updateComment, deleteComment, deleteComments } from "../../../api/modules/comment.js";
import { toast } from "../../../toast.js";

const props = defineProps({
  show: { type: Boolean, default: false },
  projectId: { type: String, required: true },
  targetType: { type: String, required: true }, // 'plan' | 'requirement'
  targetId: { type: String, required: true },
  // 正文中有引用标注的评论 id 集合（父级扫描 richContainer 得出）；null = 未提供，保持全部可点击（兼容旧用法）
  locatableIds: { type: Array, default: null },
});
const emit = defineEmits(["loaded", "changed", "quoted", "locate-quote", "quote-removed"]);

const comments = ref([]);
const draft = ref("");
const inputEl = ref(null);
const listEl = ref(null);
const panelEl = ref(null);
const editingId = ref("");
const editDraft = ref("");
const saving = ref(false);
const flashId = ref("");
const panelWidth = ref(loadWidth());

const WIDTH_KEY = "nvm-comment-panel-width";
const WIDTH_MIN = 260;
const WIDTH_MAX = 480;
const WIDTH_DEFAULT = 300;
const INPUT_HEIGHT_KEY = "nvm-comment-input-h";

function loadWidth() {
  const n = Number(localStorage.getItem(WIDTH_KEY));
  return Number.isInteger(n) && n >= WIDTH_MIN && n <= WIDTH_MAX ? n : WIDTH_DEFAULT;
}
function saveWidth() {
  try { localStorage.setItem(WIDTH_KEY, String(panelWidth.value)); } catch {}
}

// ===== 分栏宽度拖拽 =====
let resizing = false;
function onResizeStart(e) {
  e.preventDefault();
  resizing = true;
  const startRight = panelEl.value.getBoundingClientRect().right;
  panelEl.value.setPointerCapture?.(e.pointerId);
  panelEl.value.dataset.dragging = "1";
  const move = (ev) => {
    if (!resizing) return;
    // 拖拽柄在面板左缘：用起拖时固定的右边界计算宽度，避免布局回流造成抖动
    const next = Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, Math.round(startRight - ev.clientX)));
    panelWidth.value = next;
  };
  const up = () => {
    resizing = false;
    delete panelEl.value.dataset.dragging;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    saveWidth();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}
function resetWidth() {
  panelWidth.value = WIDTH_DEFAULT;
  saveWidth();
}

// ===== 输入框高度拖拽放大（提交后复位） =====
let inputResizing = false;
function onInputResizeStart(e) {
  e.preventDefault();
  inputResizing = true;
  const el = inputEl.value;
  const startY = e.clientY;
  const startH = el.offsetHeight;
  const move = (ev) => {
    if (!inputResizing) return;
    const h = Math.min(320, Math.max(52, startH + (startY - ev.clientY)));
    el.style.height = h + "px";
  };
  const up = () => {
    inputResizing = false;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    try { localStorage.setItem(INPUT_HEIGHT_KEY, el.style.height); } catch {}
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}
function resetInputHeight() {
  if (inputEl.value) inputEl.value.style.height = "";
  try { localStorage.removeItem(INPUT_HEIGHT_KEY); } catch {}
}

// ===== 划词引用（父级选中文字后调 beginQuote，提交时携带锚，Esc 取消）=====
// 注意：pendingQuote 必须声明在下方 immediate watch 之前，否则 setup 阶段
// watch 回调调 cancelQuote() 会触发 TDZ（Cannot access before initialization），
// 导致 load() 永远不执行 → 评论面板恒为 0 条（修复）
const pendingQuote = ref(null);
function beginQuote(anchor) {
  pendingQuote.value = anchor;
  inputEl.value?.focus();
}
function cancelQuote() {
  pendingQuote.value = null;
}

// ===== 数据 =====
let loadSeq = 0;
async function load() {
  const seq = ++loadSeq;
  const res = await listComments(props.projectId, { targetType: props.targetType, targetId: props.targetId });
  if (seq !== loadSeq) return; // 过期响应丢弃
  if (res?.ok) {
    comments.value = res.data || [];
    emit("loaded", comments.value.length);
  } else {
    // 诊断：此前失败静默导致「评论 0 条」无提示（临时排查用）
    console.warn("[comment-panel] load failed:", props.projectId, props.targetType, props.targetId, res);
    toast(res?.error || "加载评论失败", "error");
  }
}

// 评论随对象切换重拉；输入中切对象丢弃前由父级确认（CommentPanel 只负责清态）
watch(() => [props.projectId, props.targetType, props.targetId], () => {
  comments.value = [];
  draft.value = "";
  cancelEdit();
  cancelQuote();
  resetInputHeight();
  if (props.targetId) load();
}, { immediate: true });

// IME 防护：输入法选词回车不当提交
function isComposingEvent(e) {
  return e.isComposing || e.keyCode === 229;
}

function onInputKeydown(e) {
  if (e.key === "Enter" && !e.shiftKey) {
    if (isComposingEvent(e)) return;
    e.preventDefault();
    send();
  } else if (e.key === "Escape") {
    if (isComposingEvent(e)) return;
    draft.value = "";
    cancelQuote();
  }
}

async function send() {
  const content = draft.value.trim();
  if (!content) return;
  const body = { targetType: props.targetType, targetId: props.targetId, content };
 // 划词引用评论：附带引用文本与纯文本偏移锚
  if (pendingQuote.value) {
    body.quote = pendingQuote.value.text;
    body.quoteAnchor = JSON.stringify({ start: pendingQuote.value.start, end: pendingQuote.value.end });
  }
  saving.value = true;
  const res = await addComment(props.projectId, body);
  saving.value = false;
  if (res?.ok) {
    // 乐观插入列表顶部（服务端排序新→旧）
    comments.value.push(res.data);
    draft.value = "";
    resetInputHeight();
    emit("loaded", comments.value.length);
    emit("changed");
    if (pendingQuote.value) {
      emit("quoted", { comment: res.data, anchor: pendingQuote.value });
      pendingQuote.value = null;
    }
    // 时间升序列表：滚动条定位到最下端（最新评论）
    await nextTick();
    if (listEl.value) listEl.value.scrollTo({ top: listEl.value.scrollHeight, behavior: "smooth" });
    toast("已评论");
  } else {
    toast(res?.error || "评论失败", "error");
  }
}

// 点击评论引用块 → 通知父级定位正文高亮；纯文字引用（无正文标注）提示后不定位
function isLocatable(c) {
  if (!props.locatableIds) return true;
  return props.locatableIds.includes(c.id);
}
function locateQuote(c) {
  if (!isLocatable(c)) {
    toast("该引用为纯文字引用（无正文标注），不可定位", "error");
    return;
  }
  emit("locate-quote", c);
}

function startEdit(c) {
  editingId.value = c.id;
  editDraft.value = c.content;
}
function cancelEdit() {
  editingId.value = "";
  editDraft.value = "";
}
function onEditKeydown(e) {
  if (e.key === "Enter" && !e.shiftKey) {
    if (isComposingEvent(e)) return;
    e.preventDefault();
    saveEdit();
  }
}
async function saveEdit() {
  const content = editDraft.value.trim();
  if (!content) return;
  saving.value = true;
  const res = await updateComment(props.projectId, editingId.value, { content });
  saving.value = false;
  if (res?.ok) {
    // 乐观更新本地条目
    const idx = comments.value.findIndex((c) => c.id === editingId.value);
    if (idx >= 0) comments.value[idx] = res.data;
    cancelEdit();
    emit("changed");
    toast("已更新评论");
  } else {
    toast(res?.error || "更新失败", "error");
  }
}

let askHandler = null;
/** 父级注入删除确认（复用各自弹窗的 ConfirmModal）：fn(comment) => Promise<boolean> */
function setConfirmHandler(fn) { askHandler = fn; }
async function askDelete(c) {
  const res = await deleteComment(props.projectId, c.id);
  // 静默：成功与并发已删都不提示，也无需二次确认
  comments.value = comments.value.filter((x) => x.id !== c.id);
  emit("loaded", comments.value.length);
  emit("quote-removed", c.id);
  if (res?.ok) emit("changed");
}

/** 全部删除：二次确认后分批删除（后端单批上限 50），成功后静默 */
async function clearAllComments() {
  const total = comments.value.length;
  if (!total) return;
  const ok = await confirmDialog({
    title: "删除全部评论",
    message: `确定删除全部 ${total} 条评论？此操作不可撤销。`,
    confirmText: "全部删除",
  });
  if (!ok) return;
  const ids = comments.value.map((c) => c.id);
  for (let i = 0; i < ids.length; i += 50) {
    const res = await deleteComments(props.projectId, ids.slice(i, i + 50));
    if (!res?.ok) {
      toast(res?.error || "删除失败", "error");
      return;
    }
  }
  // 逐条通知父级清理正文高亮（划词引用），再清空本地
  for (const id of ids) emit("quote-removed", id);
  comments.value = [];
  emit("loaded", 0);
  emit("changed");
}

/** 定位到某条评论并闪烁高亮（划词引用反向定位用） */
let flashTimer = null;
function scrollToComment(id) {
  flashId.value = "";
  if (flashTimer) clearTimeout(flashTimer);
  requestAnimationFrame(() => {
    const el = listEl.value?.querySelector(`[data-comment-id="${id}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    flashId.value = id;
    flashTimer = setTimeout(() => { flashId.value = ""; }, 2400);
  });
}

function formatTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

defineExpose({ load, scrollToComment, beginQuote, focusInput: () => inputEl.value?.focus(), setConfirmHandler, resetInputHeight });
</script>

<style scoped>
.cp-panel {
  flex: none;
  min-width: 0;
  padding-left: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  position: relative;
}
/* 左缘拖拽柄：加宽命中区域 + 常显细柄，悬停/拖拽时高亮，支持双击复位 */
.cp-resize {
  position: absolute;
  left: -4px;
  top: 0;
  bottom: 0;
  width: 12px;
  cursor: col-resize;
  z-index: 6;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
}
.cp-resize::after {
  content: "";
  width: 2px;
  height: 44px;
  border-radius: 1px;
  background: var(--border);
  opacity: 0.7;
  transition: background 0.15s ease, opacity 0.15s ease, height 0.15s ease;
}
.cp-resize:hover::after,
.cp-panel[data-dragging="1"] .cp-resize::after {
  background: var(--accent);
  opacity: 1;
  height: 64px;
}
.cp-resize:hover { background: var(--accent-subtle); }
.cp-panel[data-dragging="1"] { user-select: none; }
.cp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
}
.cp-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
  flex-shrink: 0;
}
/* 全部删除：无评论时不渲染，二次确认后静默执行 */
.cp-clear {
  height: 22px;
  padding: 0 8px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: transparent;
  color: var(--text-tertiary);
  font-size: 11px;
  line-height: 1;
  cursor: pointer;
  transition: color 0.15s var(--ease-out, ease), border-color 0.15s var(--ease-out, ease);
}
.cp-clear:hover {
  color: var(--danger);
  border-color: var(--danger);
}
/* 引用挂起提示条 */
.cp-pending {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--accent-warm-hover);
  background: var(--accent-warm-subtle);
  border-radius: 5px;
  padding: 4px 8px;
}
.cp-pending-text {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.cp-pending-cancel {
  flex: none;
  border: none;
  background: transparent;
  color: var(--text-tertiary);
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
  padding: 0 2px;
}
.cp-pending-cancel:hover { color: var(--text); }
.cp-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.cp-empty {
  color: var(--text-tertiary);
  font-size: 12px;
  text-align: center;
  padding: 24px 0;
}
.cp-item {
  border-left: 2px solid var(--accent-warm);
  padding-left: 10px;
  border-radius: 0;
  transition: background var(--duration-fast) var(--ease-out);
}
/* 反向定位闪烁 */
.cp-flash {
  background: var(--accent-subtle);
}
.cp-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--text-tertiary);
}
.cp-edited { font-style: italic; }
.cp-ops {
  margin-left: auto;
  display: flex;
  gap: 4px;
  visibility: hidden;
}
.cp-item:hover .cp-ops { visibility: visible; }
.cp-op {
  border: none;
  background: transparent;
  color: var(--text-tertiary);
  font-size: 11px;
  cursor: pointer;
  padding: 1px 4px;
  border-radius: 4px;
}
.cp-op:hover { color: var(--text); background: var(--bg-hover); }
.cp-op-danger:hover { color: var(--status-delay-text); }
.cp-op-save { color: var(--accent); }
.cp-quote {
  font-size: 11.5px;
  color: var(--text-tertiary);
  background: var(--accent-warm-subtle);
  padding: 2px 6px;
  margin: 4px 0;
  border-radius: 4px;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.cp-quote:hover { color: var(--text-secondary); }
/* 纯文字引用（无正文标注，如 Agent 批量添加）：灰显不可定位 */
.cp-quote-plain {
  cursor: default;
  color: var(--text-tertiary);
  background: var(--bg-hover);
  border-left: 2px solid var(--border);
}
.cp-quote-plain:hover { color: var(--text-tertiary); }
.cp-body {
  font-size: 13px;
  color: var(--text);
  line-height: 1.5;
  word-break: break-word;
  white-space: pre-wrap;
}
.cp-edit-box {
  width: 100%;
  border: 0.5px solid var(--border);
  border-radius: 6px;
  font-size: 12.5px;
  padding: 6px 8px;
  background: var(--bg-card);
  color: var(--text);
  resize: vertical;
  min-height: 56px;
  outline: none;
}
.cp-edit-box:focus { border-color: var(--text); }
.cp-edit-ops {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 4px;
}
.cp-input-wrap {
  flex-shrink: 0;
  position: relative;
}
.cp-input {
  width: 100%;
  box-sizing: border-box;
  border: 0.5px solid var(--border);
  border-radius: 6px;
  font-size: 12.5px;
  padding: 7px 8px;
  background: var(--bg-card);
  color: var(--text);
  resize: none;
  min-height: 52px;
  max-height: 320px;
  outline: none;
  overflow-y: auto;
  transition: border-color var(--duration-fast) var(--ease-out);
}
.cp-input:focus { border-color: var(--text); }
/* 输入框上边框拖拽柄：贴顶 6px 热区，上下拖调整高度 */
.cp-input-resize {
  position: absolute;
  left: 0;
  right: 0;
  top: -3px;
  height: 6px;
  cursor: ns-resize;
  z-index: 2;
}
.cp-input-resize::after {
  content: "";
  position: absolute;
  left: 50%;
  top: 50%;
  width: 24px;
  height: 2px;
  transform: translate(-50%, -50%);
  border-radius: 1px;
  background: var(--text-tertiary);
}
.cp-input-resize:hover::after { background: var(--text); }
</style>
