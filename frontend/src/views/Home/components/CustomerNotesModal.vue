<template>
  <FloatPanel
    :model-value="modelValue"
    :title="`${customer?.name || ''} · 备注`"
    :default-width="760"
    :default-height="600"
    :min-width="520"
    :min-height="400"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="cn-body">
      <!-- 便利贴墙：只保留右上角时间 + 右上角删除，其余装饰全部去掉 -->
      <div class="cn-wall">
        <div v-for="(n, i) in notes" :key="n.id" class="cn-note" :class="`tone-${i % 5}`">
          <button class="cn-del" title="删除备注" @click="askDelete(n)">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
          <div class="cn-time">{{ fmtTime(n.createdAt) }}</div>
          <div v-if="editingId === n.id" class="cn-edit">
            <textarea v-model="editingText" class="cn-edit-area" rows="5" @keydown.esc="cancelEdit" />
            <div class="cn-edit-ops">
              <button class="cn-mini" @click="cancelEdit">取消</button>
              <button class="cn-mini primary" @click="saveEdit(n)">保存</button>
            </div>
          </div>
          <!-- pre-wrap：原样保留换行与连续空格 -->
          <div v-else class="cn-content" :title="'双击编辑'" @dblclick="startEdit(n)">{{ n.content }}</div>
        </div>

        <div v-if="!loading && notes.length === 0" class="cn-empty">还没有备注，在下方写一条吧</div>
      </div>

      <!-- 底部输入：兼容回车与空格 -->
      <div class="cn-composer">
        <textarea
          v-model="draft"
          class="cn-input"
          rows="3"
          placeholder="写点什么…（回车换行，Ctrl+Enter 提交）"
          @keydown.ctrl.enter.prevent="submit"
        />
        <button class="cn-submit" :disabled="!draft.trim() || submitting" @click="submit">
          {{ submitting ? "提交中…" : "添加" }}
        </button>
      </div>
    </div>
  </FloatPanel>
</template>

<script setup>
import { ref, watch } from "vue";
import FloatPanel from "../../../components/FloatPanel.vue";
import { listCustomerNotes, createCustomerNote, updateCustomerNote, deleteCustomerNote } from "../../../api/modules/customer.js";
import { toast } from "../../../toast.js";
import { confirmDialog } from "../../../utils/confirm.js";

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  customer: { type: Object, default: null },
});
const emit = defineEmits(["update:modelValue", "count-change"]);

const notes = ref([]);
const loading = ref(false);
const draft = ref("");
const submitting = ref(false);
const editingId = ref(null);
const editingText = ref("");

async function load() {
  if (!props.customer?.id) return;
  loading.value = true;
  try {
    const res = await listCustomerNotes(props.customer.id);
    if (res?.ok) {
      notes.value = res.data || [];
      emit("count-change", { customerId: props.customer.id, count: notes.value.length });
    } else {
      toast(res?.error || "加载备注失败", "error");
    }
  } finally {
    loading.value = false;
  }
}

watch(() => props.modelValue, (v) => {
  if (v) {
    draft.value = "";
    editingId.value = null;
    load();
  }
});

/** 提交：原文保存，不做 trim 回写（只校验非空） */
async function submit() {
  const content = draft.value;
  if (!content.trim()) return;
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

function startEdit(n) {
  editingId.value = n.id;
  editingText.value = n.content;
}
function cancelEdit() {
  editingId.value = null;
  editingText.value = "";
}
async function saveEdit(n) {
  const content = editingText.value;
  if (!content.trim()) return toast("备注内容不能为空", "error");
  const res = await updateCustomerNote(props.customer.id, n.id, { content }, { silent: true });
  if (res?.ok) {
    cancelEdit();
    await load();
  } else {
    toast(res?.error || "保存失败", "error");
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
.cn-wall {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 12px;
  align-content: start;
  padding: 2px;
}

/* 便利贴 */
.cn-note {
  position: relative;
  padding: 10px 12px 14px;
  border-radius: 6px;
  min-height: 130px;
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

/* 核心：pre-wrap 保留换行与连续空格，不做折叠 */
.cn-content {
  margin-top: 6px;
  flex: 1;
  font-size: 12.5px;
  line-height: 1.6;
  color: #2b2b2b;
  white-space: pre-wrap;
  word-break: break-word;
  overflow-y: auto;
  max-height: 220px;
}

.cn-edit { margin-top: 6px; flex: 1; display: flex; flex-direction: column; }
.cn-edit-area {
  flex: 1;
  width: 100%;
  box-sizing: border-box;
  padding: 6px;
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.7);
  font-size: 12.5px;
  line-height: 1.6;
  font-family: inherit;
  resize: none;
  outline: none;
  white-space: pre-wrap;
}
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
  grid-column: 1 / -1;
  padding: 40px;
  text-align: center;
  font-size: 12px;
  color: var(--text-tertiary);
}

/* 底部输入 */
.cn-composer {
  flex-shrink: 0;
  display: flex;
  gap: 8px;
  align-items: flex-end;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--border-light);
}
.cn-input {
  flex: 1;
  box-sizing: border-box;
  padding: 8px 10px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  font-size: 12.5px;
  line-height: 1.6;
  font-family: inherit;
  background: var(--bg-card);
  color: var(--text);
  resize: vertical;
  outline: none;
  white-space: pre-wrap;
}
.cn-input:focus { border-color: var(--text); }
.cn-submit {
  height: 34px;
  padding: 0 16px;
  border: none;
  border-radius: var(--radius-md);
  background: var(--accent);
  color: #fff;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  flex-shrink: 0;
}
.cn-submit:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
