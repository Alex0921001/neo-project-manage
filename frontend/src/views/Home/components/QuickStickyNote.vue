<template>
  <Teleport to="body" :disabled="!fullscreen">
  <div
    ref="rootEl"
    class="qsn"
    :data-task-id="task.id"
    :class="[colorClass, { 'is-focused': focused, 'is-dragging': dragging, 'is-resizing': resizing, 'is-fullscreen': fullscreen }]"
    :style="noteStyle"
    @mousedown.capture="onRootMouseDown"
  >
    <div class="qsn-inner">
      <!-- 头部：+（新增相邻便签） / 正式任务标签 / 颜色选择 / × 删除 -->
      <div class="qsn-head" @mousedown.stop.prevent="startDrag" @dblclick.stop="onHeaderDblClick">
        <button class="qsn-icon qsn-add" title="添加相邻便签" @mousedown.stop @click.stop="$emit('add')">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        </button>
        <div class="qsn-head-right">
          <button
            v-if="task.status === 'converted'"
            class="qsn-formal-tag"
            title="已转为正式任务，点击打开"
            @mousedown.stop.prevent
            @click.stop="$emit('open-project')"
          >正式任务</button>
          <button
            class="qsn-icon qsn-color-btn"
            title="便签颜色"
            @mousedown.stop
            @click.stop="paletteOpen = !paletteOpen"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>
          </button>
          <button class="qsn-icon qsn-del" title="删除便签" @mousedown.stop.prevent @click.stop="$emit('delete')">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
          </button>
          <button
            class="qsn-icon qsn-full-btn"
            :title="fullscreen ? '退出全屏' : '全屏查看'"
            @mousedown.stop
            @click.stop="toggleFullscreen"
          >
            <svg v-if="!fullscreen" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H5a1 1 0 0 0-1 1v4"/><path d="M15 4h4a1 1 0 0 1 1 1v4"/><path d="M9 20H5a1 1 0 0 1-1-1v-4"/><path d="M15 20h4a1 1 0 0 0 1-1v-4"/></svg>
            <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h5V4"/><path d="M20 9h-5V4"/><path d="M4 15h5v5"/><path d="M20 15h-5v5"/></svg>
          </button>
        </div>
        <div v-if="paletteOpen" class="qsn-palette" @mousedown.stop.prevent>
          <button
            v-for="c in NOTE_COLORS"
            :key="c.key"
            class="qsn-swatch"
            :class="{ 'is-selected': effectiveColorKey === c.key }"
            :style="{ background: c.hex }"
            :title="c.label"
            @click.stop="pickColor(c.key)"
          >
            <svg v-if="effectiveColorKey === c.key" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#2b2b2b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 12.5 10 17.5 19 7"/></svg>
          </button>
        </div>
      </div>

      <!-- 内容：点击即聚焦，失焦自动保存 -->
      <div class="qsn-body" @wheel.stop @click="onBodyClick">
        <div
          ref="editorEl"
          class="qsn-content"
          :class="{ 'is-empty': isEmpty }"
          contenteditable="true"
          spellcheck="false"
          data-placeholder="记笔记..."
          @focus="onFocus"
          @blur="onBlur"
          @input="onInput"
          @keyup="onInput"
          @click="onEditorClick"
          @paste="onPaste"
          @dragover.prevent="onEditorDragOver"
          @drop.stop.prevent="onDrop"
        ></div>
      </div>

      <!-- 底部：左侧富文本工具，右侧完成/归档 -->
      <div class="qsn-foot">
        <div class="qsn-tools">
          <button class="qsn-tool qsn-tool-text" title="加粗" @mousedown.prevent="exec('bold')"><b>B</b></button>
          <button class="qsn-tool qsn-tool-text" title="斜体" @mousedown.prevent="exec('italic')"><i>I</i></button>
          <button class="qsn-tool qsn-tool-text" title="下划线" @mousedown.prevent="exec('underline')"><u>U</u></button>
          <button class="qsn-tool qsn-tool-text" title="删除线" @mousedown.prevent="exec('strikeThrough')"><s>ab</s></button>
          <button class="qsn-tool" title="无序列表" @mousedown.prevent="exec('insertUnorderedList')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="9" y1="6" x2="20" y2="6"/><line x1="9" y1="12" x2="20" y2="12"/><line x1="9" y1="18" x2="20" y2="18"/><circle cx="4.5" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="4.5" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="4.5" cy="18" r="1.2" fill="currentColor" stroke="none"/></svg>
          </button>
          <button class="qsn-tool" title="插入图片" @mousedown.prevent="pickImage">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.4"/><path d="M21 16l-5-5-9 9"/></svg>
          </button>
          <input ref="fileInputRef" type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple style="display: none" @change="onImageFileChange" />
        </div>
        <div class="qsn-actions">
          <button v-if="canReopen" class="qsn-action-btn" @click.stop="$emit('reopen')">撤销</button>
          <button v-if="canConvert" class="qsn-action-btn" @click.stop="$emit('convert')">转正</button>
          <button v-if="task.status === 'active'" class="qsn-action-btn" @click.stop="$emit('complete')">完成</button>
          <button v-if="task.status === 'done' || task.status === 'converted'" class="qsn-action-btn" @click.stop="$emit('archive')">归档</button>
        </div>
      </div>
    </div>

    <!-- 8 向缩放把手：四边 + 四角 -->
    <div
      v-for="dir in RESIZE_DIRS"
      :key="dir"
      class="qsn-resize"
      :class="'qsn-resize-' + dir"
      @mousedown.stop.prevent="startResize($event, dir)"
    ></div>
  </div>
  </Teleport>
</template>

<script setup>
import { ref, reactive, computed, watch, nextTick, onMounted, onBeforeUnmount } from "vue";
import { toast } from "../../../toast.js";
import {
  noteInitialHtml,
  sanitizeNoteHtml,
  noteHtmlToPlainText,
  compressImageFile,
} from "../../../utils/quickNote.js";

const props = defineProps({
  task: { type: Object, required: true },
  autofocus: { type: Boolean, default: false },
});
const emit = defineEmits([
  "activate",
  "save-content",
  "update-layout",
  "add",
  "delete",
  "complete",
  "archive",
  "convert",
  "reopen",
  "update-color",
  "preview-image",
  "open-project",
  "autofocus-done",
]);

const MIN_W = 220;
const MIN_H = 160;
const RESIZE_DIRS = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

const rootEl = ref(null);
const editorEl = ref(null);
const fileInputRef = ref(null);
const focused = ref(false);
const isEmpty = ref(true);
const paletteOpen = ref(false);
const fullscreen = ref(false);
const NOTE_COLORS = [
  { key: "yellow", label: "黄色", hex: "#FFE66E" },
  { key: "green", label: "绿色", hex: "#A1EF9B" },
  { key: "pink", label: "粉色", hex: "#FFAFDF" },
  { key: "purple", label: "紫色", hex: "#D7AFFF" },
  { key: "blue", label: "蓝色", hex: "#9EDFFF" },
];
const NOTE_COLOR_MAP = Object.fromEntries(NOTE_COLORS.map((c) => [c.key, c]));
const dragging = ref(false);
const resizing = ref(false);

const pos = reactive({
  x: Number(props.task.x) || 40,
  y: Number(props.task.y) || 40,
  w: Math.max(MIN_W, Number(props.task.width) || 340),
  h: Math.max(MIN_H, Number(props.task.height) || 260),
});

const canConvert = computed(() => props.task.status === "active" || props.task.status === "done");
const canReopen = computed(() => props.task.status === "done");
// 自定义颜色优先；未设置时跟随状态：未完成黄色 / 已完成（含已转正）绿色
const effectiveColorKey = computed(() => {
  const saved = String(props.task.color || "").trim();
  if (NOTE_COLOR_MAP[saved]) return saved;
  return props.task.status === "active" ? "yellow" : "green";
});
const colorClass = computed(() => `color-${effectiveColorKey.value}`);

function toggleFullscreen() {
  paletteOpen.value = false;
  fullscreen.value = !fullscreen.value;
}

function onHeaderDblClick(e) {
  if (e.target?.closest?.("button")) return;
  toggleFullscreen();
}

function onFullscreenKeydown(e) {
  if (e.key === "Escape" && fullscreen.value) fullscreen.value = false;
}
const noteStyle = computed(() => {
  if (fullscreen.value) {
    return { left: "0px", top: "0px", width: "100vw", height: "100vh", zIndex: 3000, borderRadius: "0" };
  }
  return {
    left: `${pos.x}px`,
    top: `${pos.y}px`,
    width: `${pos.w}px`,
    height: `${pos.h}px`,
    zIndex: Number(props.task.zIndex) || 1,
  };
});

watch(
  () => [props.task.x, props.task.y, props.task.width, props.task.height],
  ([x, y, w, h]) => {
    if (dragging.value || resizing.value) return;
    if (Number.isFinite(Number(x))) pos.x = Number(x);
    if (Number.isFinite(Number(y))) pos.y = Number(y);
    if (Number.isFinite(Number(w))) pos.w = Math.max(MIN_W, Number(w));
    if (Number.isFinite(Number(h))) pos.h = Math.max(MIN_H, Number(h));
  }
);

// ===== 内容加载 / 同步 =====
function applyContentFromTask() {
  const el = editorEl.value;
  if (!el) return;
  const html = noteInitialHtml(props.task);
  if (el.innerHTML !== html) el.innerHTML = html;
  isEmpty.value = !html || !elHasContent(el);
}
function elHasContent(el) {
  if (!el) return false;
  if (el.querySelector("img")) return true;
  return !!(el.textContent || "").replace(/[\u200b\u00a0]/g, " ").trim();
}
// 外部数据变化（刷新 / 状态切换）且不在编辑态时同步内容
watch(
  () => [props.task.id, props.task.contentHtml, props.task.content],
  () => {
    if (focused.value || dragging.value || resizing.value) return;
    applyContentFromTask();
  }
);

function onRootMouseDown() {
  // 点击另一张便签时先让旧编辑器失焦保存，避免旧便签保持编辑态
  const ae = document.activeElement;
  if (ae && ae.isContentEditable && !rootEl.value?.contains(ae)) {
    try { ae.blur(); } catch { /* ignore */ }
  }
  emit("activate");
}

// ===== 聚焦 / 失焦自动保存 =====
function focusEditorAtEnd() {
  const el = editorEl.value;
  if (!el) return;
  el.focus();
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}
function onFocus() {
  focused.value = true;
  emit("activate");
}
function onBlur() {
  focused.value = false;
  paletteOpen.value = false;
  const el = editorEl.value;
  if (!el) return;
  const html = sanitizeNoteHtml(el.innerHTML);
  const plain = noteHtmlToPlainText(html);
  // 归一化 DOM（空内容清成空串；去掉浏览器自动生成的 <br> 等）
  if (el.innerHTML !== html) el.innerHTML = html;
  isEmpty.value = !html;
  const prevHtml = props.task.contentHtml || "";
  const prevPlain = props.task.content || "";
  if (html !== prevHtml || plain !== prevPlain) {
    emit("save-content", { content: plain, contentHtml: html });
  }
}
function onInput() {
  const el = editorEl.value;
  if (el) isEmpty.value = !elHasContent(el);
}

// ===== 工具栏富文本命令 =====
function exec(cmd, value = null) {
  const el = editorEl.value;
  if (!el) return;
  el.focus();
  try {
    document.execCommand(cmd, false, value);
  } catch { /* ignore */ }
  onInput();
}
function saveSelection() {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0);
  if (!editorEl.value?.contains(range.commonAncestorContainer)) return null;
  return range.cloneRange();
}
function restoreSelection(range) {
  const el = editorEl.value;
  if (!el) return;
  el.focus();
  const sel = window.getSelection();
  if (!sel) return;
  sel.removeAllRanges();
  if (range && el.contains(range.startContainer) && el.contains(range.endContainer)) {
    sel.addRange(range);
  } else {
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(false);
    sel.addRange(r);
  }
}

// ===== 图片插入（工具栏 / 粘贴 / 拖入）=====
let pendingImageRange = null;
function pickImage() {
  pendingImageRange = saveSelection();
  fileInputRef.value?.click();
}
async function onImageFileChange(e) {
  const files = [...(e.target.files || [])];
  e.target.value = "";
  for (const f of files) {
    await insertImageFile(f, pendingImageRange);
  }
  pendingImageRange = null;
}
async function insertImageFile(file, range = null, insertRange = null) {
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    toast("单张图片不能超过 5MB", "error");
    return;
  }
  try {
    const dataUrl = await compressImageFile(file);
    if (dataUrl.length > 8 * 1024 * 1024) {
      toast("图片过大，请压缩后再插入", "error");
      return;
    }
    const el = editorEl.value;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      if (insertRange || range) {
        const r = (insertRange || range).cloneRange();
        if (el.contains(r.startContainer) && el.contains(r.endContainer)) sel.addRange(r);
        else {
          const end = document.createRange();
          end.selectNodeContents(el);
          end.collapse(false);
          sel.addRange(end);
        }
      } else {
        const end = document.createRange();
        end.selectNodeContents(el);
        end.collapse(false);
        sel.addRange(end);
      }
    }
    try {
      document.execCommand("insertImage", false, dataUrl);
    } catch {
      const img = document.createElement("img");
      img.setAttribute("src", dataUrl);
      const s = window.getSelection();
      if (s && s.rangeCount) {
        const r = s.getRangeAt(0);
        r.deleteContents();
        r.insertNode(img);
        r.setStartAfter(img);
        r.collapse(true);
        s.removeAllRanges();
        s.addRange(r);
      } else {
        el.appendChild(img);
      }
    }
    onInput();
  } catch (err) {
    toast(err?.message || "图片处理失败", "error");
  }
}

function onEditorDragOver(e) {
  const hasFiles = e.dataTransfer?.files?.length || e.dataTransfer?.types?.includes("Files");
  if (!hasFiles) return;
  e.stopPropagation();
}
async function onDrop(e) {
  const files = [...(e.dataTransfer?.files || [])].filter((f) => /^image\//i.test(f.type || "") || /\.(png|jpe?g|gif|webp)$/i.test(f.name || ""));
  if (!files.length) return;
  let range = null;
  try {
    range = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
  } catch { /* ignore */ }
  for (const f of files) await insertImageFile(f, range, range);
  onInput();
}
function onPaste(e) {
  const items = [...(e.clipboardData?.items || [])];
  const imageItem = items.find((it) => it.kind === "file" && String(it.type || "").startsWith("image/"));
  if (imageItem) {
    e.preventDefault();
    const file = imageItem.getAsFile();
    if (file) insertImageFile(file, saveSelection());
    return;
  }
  // 仅粘贴纯文本，避免外部 HTML 污染（富文本格式用底部工具栏调整）
  const cd = e.clipboardData;
  if (!cd) return;
  const text = cd.getData("text/plain");
  e.preventDefault();
  if (text) {
    const range = saveSelection();
    restoreSelection(range);
    try {
      document.execCommand("insertText", false, text);
    } catch {
      const sel = window.getSelection();
      if (sel && sel.rangeCount) {
        const r = sel.getRangeAt(0);
        r.deleteContents();
        const node = document.createTextNode(text);
        r.insertNode(node);
        r.setStartAfter(node);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
      }
    }
  }
  onInput();
}

function onEditorClick(e) {
  const img = e.target?.closest?.("img");
  if (img && editorEl.value?.contains(img)) {
    e.preventDefault();
    e.stopPropagation();
    const src = img.getAttribute("src");
    if (src) emit("preview-image", src);
  }
}
function onBodyClick(e) {
  // 点击正文内部（含列表项 / 加粗等子元素）交给浏览器接管光标定位，不能强制移到末尾
  if (editorEl.value?.contains(e.target)) return;
  // 仅点击内容下方留白时聚焦到末尾
  focusEditorAtEnd();
}

// ===== 拖动（头部）=====
let dragStart = null;
function startDrag(e) {
  if (fullscreen.value) return;
  if (e.button !== 0) return;
  if (e.target.closest("button")) return;
  dragging.value = true;
  paletteOpen.value = false;
  dragStart = { clientX: e.clientX, clientY: e.clientY, x: pos.x, y: pos.y, moved: false };
  window.addEventListener("mousemove", onDragMove);
  window.addEventListener("mouseup", onDragUp);
}
function onDragMove(e) {
  if (!dragStart) return;
  const dx = e.clientX - dragStart.clientX;
  const dy = e.clientY - dragStart.clientY;
  if (Math.abs(dx) > 1 || Math.abs(dy) > 1) dragStart.moved = true;
  pos.x = Math.round(dragStart.x + dx);
  pos.y = Math.round(dragStart.y + dy);
}
function onDragUp() {
  if (!dragStart) return;
  const moved = dragStart.moved;
  dragStart = null;
  dragging.value = false;
  window.removeEventListener("mousemove", onDragMove);
  window.removeEventListener("mouseup", onDragUp);
  if (moved) emit("update-layout", { x: pos.x, y: pos.y });
}

// ===== 缩放（四边 + 四角）=====
let resizeStart = null;
function startResize(e, dir) {
  if (fullscreen.value) return;
  resizeStart = {
    clientX: e.clientX,
    clientY: e.clientY,
    x: pos.x,
    y: pos.y,
    w: pos.w,
    h: pos.h,
    dir,
    moved: false,
  };
  resizing.value = true;
  window.addEventListener("mousemove", onResizeMove);
  window.addEventListener("mouseup", onResizeUp);
}
function onResizeMove(e) {
  if (!resizeStart) return;
  const { dir, clientX, clientY, x, y, w, h } = resizeStart;
  const dx = e.clientX - clientX;
  const dy = e.clientY - clientY;
  if (Math.abs(dx) > 0 || Math.abs(dy) > 0) resizeStart.moved = true;
  let nx = x, ny = y, nw = w, nh = h;
  if (dir.includes("e")) nw = Math.max(MIN_W, w + dx);
  if (dir.includes("w")) {
    nw = Math.max(MIN_W, w - dx);
    nx = x + (w - nw);
  }
  if (dir.includes("s")) nh = Math.max(MIN_H, h + dy);
  if (dir.includes("n")) {
    nh = Math.max(MIN_H, h - dy);
    ny = y + (h - nh);
  }
  pos.x = Math.round(nx);
  pos.y = Math.round(ny);
  pos.w = Math.round(nw);
  pos.h = Math.round(nh);
}
function onResizeUp() {
  if (!resizeStart) return;
  const moved = resizeStart.moved;
  resizeStart = null;
  resizing.value = false;
  window.removeEventListener("mousemove", onResizeMove);
  window.removeEventListener("mouseup", onResizeUp);
  if (moved) emit("update-layout", { x: pos.x, y: pos.y, width: pos.w, height: pos.h });
}

function pickColor(key) {
  paletteOpen.value = false;
  if (!NOTE_COLOR_MAP[key]) return;
  emit("update-color", key);
}

function onDocClick() {
  if (paletteOpen.value) paletteOpen.value = false;
}

watch(
  () => props.autofocus,
  (v) => {
    if (!v) return;
    nextTick(() => {
      focusEditorAtEnd();
      emit("autofocus-done");
    });
  },
  { immediate: false }
);

onMounted(() => {
  applyContentFromTask();
  document.addEventListener("click", onDocClick);
  document.addEventListener("keydown", onFullscreenKeydown);
  if (props.autofocus) {
    nextTick(() => {
      focusEditorAtEnd();
      emit("autofocus-done");
    });
  }
});
onBeforeUnmount(() => {
  document.removeEventListener("click", onDocClick);
  document.removeEventListener("keydown", onFullscreenKeydown);
  window.removeEventListener("mousemove", onDragMove);
  window.removeEventListener("mouseup", onDragUp);
  window.removeEventListener("mousemove", onResizeMove);
  window.removeEventListener("mouseup", onResizeUp);
});
</script>

<style scoped>
.qsn {
  position: absolute;
  border-radius: 10px;
  box-shadow: 0 2px 8px rgba(60, 48, 20, 0.16);
  transition: box-shadow 140ms ease;
  user-select: none;
}
.qsn:hover {
  box-shadow: 0 6px 18px rgba(60, 48, 20, 0.22);
}
.qsn.is-dragging {
  transition: none;
  box-shadow: 0 12px 28px rgba(60, 48, 20, 0.28);
  opacity: 0.96;
}
.qsn.is-resizing { transition: none; }

/* 颜色主题：调色板取色的浅色头部，内容/底部为同色系浅底 */
.qsn.color-yellow, .qsn-fullscreen.color-yellow {
  --note-head: #FFF2AB;
  --note-body: #FFF7D1;
  --note-foot: #FFF7D1;
  --note-border: #EDE6C2;
  --note-ink: #3e3522;
  --note-muted: #8d8060;
  --note-hover: rgba(94, 73, 20, 0.10);
  --note-placeholder: #b9aa82;
  --note-tag-bg: rgba(255, 250, 232, 0.72);
  --note-tag-ink: #6a5117;
}
.qsn.color-green, .qsn-fullscreen.color-green {
  --note-head: #DFF2DB;
  --note-body: #E9F7E6;
  --note-foot: #E9F7E6;
  --note-border: #D2E6CC;
  --note-ink: #2e3d2a;
  --note-muted: #6b8165;
  --note-hover: rgba(38, 86, 33, 0.10);
  --note-placeholder: #96b18f;
  --note-tag-bg: rgba(240, 253, 236, 0.8);
  --note-tag-ink: #2f5a2a;
}
.qsn.color-pink, .qsn-fullscreen.color-pink {
  --note-head: #FFDFF4;
  --note-body: #FFF4FA;
  --note-foot: #FFF4FA;
  --note-border: #F0D6E4;
  --note-ink: #4a2b3c;
  --note-muted: #8f667e;
  --note-hover: rgba(110, 40, 80, 0.09);
  --note-placeholder: #c79bb2;
  --note-tag-bg: rgba(255, 245, 251, 0.8);
  --note-tag-ink: #7a2d55;
}
.qsn.color-purple, .qsn-fullscreen.color-purple {
  --note-head: #EBDEFF;
  --note-body: #F8F3FF;
  --note-foot: #F8F3FF;
  --note-border: #E4D8F5;
  --note-ink: #3c2c52;
  --note-muted: #7d6a96;
  --note-hover: rgba(70, 40, 120, 0.09);
  --note-placeholder: #b09cc9;
  --note-tag-bg: rgba(250, 245, 255, 0.8);
  --note-tag-ink: #52307e;
}
.qsn.color-blue, .qsn-fullscreen.color-blue {
  --note-head: #D5F0FF;
  --note-body: #EFF9FF;
  --note-foot: #EFF9FF;
  --note-border: #D3E9F6;
  --note-ink: #233b4a;
  --note-muted: #64808f;
  --note-hover: rgba(30, 80, 110, 0.09);
  --note-placeholder: #91b0c1;
  --note-tag-bg: rgba(240, 250, 255, 0.8);
  --note-tag-ink: #1f5670;
}

.qsn-inner {
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  border-radius: 10px;
  overflow: hidden;
  background: var(--note-body);
  border: none;
  color: var(--note-ink);
}

/* 头部 */
.qsn-head {
  position: relative;
  flex: 0 0 34px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 8px 0 10px;
  background: var(--note-head);
  border: none;
  cursor: move;
  user-select: none;
  transition: opacity 120ms ease, visibility 120ms ease;
}
.qsn-head-right {
  display: flex;
  align-items: center;
  gap: 4px;
}
.qsn-icon {
  width: 24px;
  height: 24px;
  border: none;
  background: transparent;
  color: var(--note-ink);
  opacity: 0.78;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
  font-size: 16px;
  line-height: 1;
  transition: background 120ms ease, opacity 120ms ease;
}
.qsn-icon:hover {
  background: var(--note-hover);
  opacity: 1;
}
.qsn-add { font-size: 18px; font-weight: 400; }
.qsn-color-btn svg, .qsn-full-btn svg { display: block; }
.qsn-formal-tag {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 11px;
  border: 1px solid var(--note-border);
  background: var(--note-tag-bg);
  color: var(--note-tag-ink);
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
}
.qsn-formal-tag:hover { filter: brightness(0.95); }
.qsn-palette {
  position: absolute;
  top: 32px;
  right: 8px;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px;
  border-radius: 8px;
  border: 1px solid rgba(60, 48, 20, 0.1);
  background: #fffdf6;
  box-shadow: 0 6px 18px rgba(50, 40, 20, 0.2);
}
.qsn-swatch {
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: transform 100ms ease;
}
.qsn-swatch:hover { transform: translateY(-1px); }

/* 内容区：只有 Y 轴 2px 滚动条，水平自动折行 */
.qsn-body {
  flex: 1;
  min-height: 0;
  box-sizing: border-box;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 10px 12px;
  scrollbar-width: thin;
  scrollbar-color: rgba(80, 70, 50, 0.28) transparent;
}
.qsn-body::-webkit-scrollbar { width: 2px; }
.qsn-body::-webkit-scrollbar-track { background: transparent; }
.qsn-body::-webkit-scrollbar-thumb {
  width: 2px;
  border-radius: 2px;
  background: rgba(80, 70, 50, 0.28);
}
.qsn-content {
  min-height: 22px;
  box-sizing: border-box;
  outline: none;
  font-size: 13.5px;
  line-height: 1.6;
  color: var(--note-ink);
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
  cursor: text;
  user-select: text;
  caret-color: var(--note-ink);
}
.qsn-content.is-empty::before {
  content: attr(data-placeholder);
  color: var(--note-placeholder);
  pointer-events: none;
}
.qsn-content :deep(img) {
  display: inline-block;
  max-width: 180px;
  max-height: 140px;
  width: auto;
  height: auto;
  object-fit: contain;
  border-radius: 4px;
  vertical-align: middle;
  margin: 2px 2px;
  cursor: zoom-in !important;
  box-shadow: 0 1px 4px rgba(30, 25, 15, 0.18);
}
.qsn-content :deep(ul),
.qsn-content :deep(ol) {
  margin: 2px 0;
  padding-left: 22px;
}
.qsn-content :deep(li) { margin: 1px 0; }
.qsn-content :deep(p),
.qsn-content :deep(div) { margin: 0 0 2px; }
.qsn-content :deep(:first-child) { margin-top: 0; }
.qsn-content :deep(:last-child) { margin-bottom: 0; }

/* 底部 */
.qsn-foot {
  flex: 0 0 auto;
  min-height: 36px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 10px;
  background: var(--note-foot);
  border-top: 1px solid var(--note-border);
  transition: opacity 120ms ease, visibility 120ms ease;
}
.qsn-tools {
  display: flex;
  align-items: center;
  gap: 2px;
}
.qsn-tool {
  min-width: 24px;
  height: 24px;
  border: none;
  background: transparent;
  color: var(--note-ink);
  opacity: 0.76;
  border-radius: 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0 3px;
  font-family: inherit;
  transition: background 120ms ease, opacity 120ms ease;
}
.qsn-tool:hover { background: var(--note-hover); opacity: 1; }
.qsn-tool-text { font-size: 12px; line-height: 1; }
.qsn-tool-text b { font-weight: 800; font-size: 12.5px; }
.qsn-tool-text i { font-style: italic; font-family: Georgia, serif; font-size: 13px; }
.qsn-tool-text u { text-decoration: underline; font-size: 12.5px; }
.qsn-tool-text s { text-decoration: line-through; font-size: 11.5px; font-weight: 600; }
.qsn-actions { display: flex; align-items: center; gap: 8px; }
.qsn-action-btn {
  border: none;
  background: transparent;
  color: var(--note-tag-ink);
  font-size: 12px;
  font-weight: 600;
  padding: 3px 8px;
  border-radius: 6px;
  cursor: pointer;
  white-space: nowrap;
  font-family: inherit;
  transition: background 120ms ease;
}
.qsn-action-btn:hover { background: var(--note-hover); }

/* 失焦且鼠标不在便签上：头尾隐藏但保留占位，内容起始位置不随显隐跳动 */
.qsn:not(.is-focused):not(:hover) .qsn-head,
.qsn:not(.is-focused):not(:hover) .qsn-foot {
  visibility: hidden;
  opacity: 0;
  pointer-events: none;
}

/* 缩放把手：仅响应命中区域与光标样式，不做任何视觉高亮 */
.qsn-resize {
  position: absolute;
  z-index: 5;
  background: transparent;
}
.qsn-resize-n { top: -3px; left: 10px; right: 10px; height: 6px; cursor: ns-resize; }
.qsn-resize-s { bottom: -3px; left: 10px; right: 10px; height: 6px; cursor: ns-resize; }
.qsn-resize-e { right: -3px; top: 10px; bottom: 10px; width: 6px; cursor: ew-resize; }
.qsn-resize-w { left: -3px; top: 10px; bottom: 10px; width: 6px; cursor: ew-resize; }
.qsn-resize-ne { top: -4px; right: -4px; width: 10px; height: 10px; cursor: nesw-resize; }
.qsn-resize-nw { top: -4px; left: -4px; width: 10px; height: 10px; cursor: nwse-resize; }
.qsn-resize-se { bottom: -4px; right: -4px; width: 10px; height: 10px; cursor: nwse-resize; }
.qsn-resize-sw { bottom: -4px; left: -4px; width: 10px; height: 10px; cursor: nesw-resize; }

/* 全屏：当前便签本身铺满视口，头/内容/底部与功能全部保留，随视口尺寸自适应 */
.qsn.is-fullscreen {
  position: fixed;
  inset: 0;
  width: 100vw !important;
  height: 100vh !important;
  left: 0 !important;
  top: 0 !important;
  z-index: 3000 !important;
  border-radius: 0;
  box-shadow: none;
  transition: none;
  background: var(--note-body);
}
.qsn.is-fullscreen:hover { box-shadow: none; }
.qsn.is-fullscreen .qsn-inner { border-radius: 0; }
.qsn.is-fullscreen .qsn-head,
.qsn.is-fullscreen .qsn-foot {
  visibility: visible !important;
  opacity: 1 !important;
  pointer-events: auto !important;
}
.qsn.is-fullscreen .qsn-resize { display: none; }
</style>
