<template>
  <div class="cn-body">
    <!-- 便利贴墙：每行一条；高度由内容撑开，不设固定高度、不出现内部滚动条 -->
    <div class="cn-wall">
      <div v-for="(n, i) in notes" :key="n.id" class="cn-note" :class="`tone-${i % 5}`">
        <button class="cn-del" title="删除备注" @click="askDelete(n)">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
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

        <!-- 展示态：富文本 HTML（服务端已清洗）；老纯文本由 formatDescription 转成安全 HTML -->
        <div
          v-else
          class="cn-content rich-view"
          title="双击编辑"
          v-html="formatDescription(n.content)"
          @click="onRichClick"
          @dblclick="startEdit(n)"
        ></div>
      </div>

      <div v-if="!loading && notes.length === 0" class="cn-empty">还没有备注，在下方写一条吧</div>
    </div>

    <!-- 图片点击放大 -->
    <teleport to="body">
      <el-image-viewer v-if="viewerVisible" :url-list="[viewerSrc]" @close="viewerVisible = false" />
    </teleport>

    <!-- 底部输入：富文本（支持插图），无提交按钮，Ctrl+Enter 提交 -->
    <div
      class="cn-composer"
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
import { ref, computed, watch } from "vue";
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

/** 进入编辑：老纯文本先转成安全 HTML，避免换行在编辑器里被吞 */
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
  padding-right: 20px;
}
.cn-del {
  position: absolute;
  top: 6px;
  right: 6px;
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
  opacity: 0;
  transition: all var(--duration-fast) var(--ease-out);
}
.cn-note:hover .cn-del { opacity: 1; }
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

/* 底部输入：富文本编辑器，撑满宽度；不再有「添加」按钮，Ctrl+Enter 提交 */
.cn-composer {
  flex-shrink: 0;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--border-light);
}
.cn-composer :deep(.rich-content) { min-height: 150px; }
.cn-composer :deep(.ProseMirror) { min-height: 128px; }
.cn-hint {
  margin-top: 6px;
  text-align: right;
  font-size: 11px;
  color: var(--text-tertiary);
}
</style>
