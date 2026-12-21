<template>
  <FloatPanel
    :model-value="modelValue"
    title="新建知识点"
    :default-width="860"
    :default-height="620"
    :min-width="620"
    :min-height="420"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="kbn-wrap">
      <!-- 类型 + 标题 同一行 -->
      <div class="kbn-row">
        <label class="kbn-label">类型</label>
        <select v-model="type" class="kbn-select">
          <option value="md">md</option>
          <option value="html">html</option>
        </select>
        <label class="kbn-label kbn-label-title">标题</label>
        <input
          ref="nameRef"
          v-model="name"
          class="kbn-input"
          maxlength="100"
          placeholder="知识点标题（不含扩展名，自动补 .md / .html）"
          @keydown.enter.stop
        />
      </div>
      <div class="kbn-editor-col">
        <label class="kbn-label">内容</label>
        <!-- md：多行纯文本；html：富文本框 -->
        <textarea
          v-if="type === 'md'"
          v-model="content"
          class="kbn-textarea"
          placeholder="输入 Markdown 内容…"
        ></textarea>
        <RichEditor
          v-else
          v-model="content"
          project-id="kb"
          placeholder="输入 HTML 内容…"
        />
      </div>
    </div>
    <template #footer>
      <span class="kbn-dir" :title="dir || '根目录'">{{ dir ? `保存到：${dir}/` : "保存到：根目录" }}</span>
      <button class="kbn-btn" :disabled="saving" @click="close">取消</button>
      <button class="kbn-btn kbn-btn-primary" :disabled="saving" @click="save">{{ saving ? "保存中…" : "保存" }}</button>
    </template>
  </FloatPanel>
</template>

<script setup>
import { ref, watch, nextTick } from "vue";
import FloatPanel from "../../../components/FloatPanel.vue";
import RichEditor from "../../../components/RichEditor.vue";
import { createKb } from "../../../api/modules/knowledge.js";
import { toast } from "../../../toast.js";

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  dir: { type: String, default: "" },
});
const emit = defineEmits(["update:modelValue", "saved"]);

const name = ref("");
const type = ref("md");
const content = ref("");
const saving = ref(false);
const nameRef = ref(null);

watch(
  () => props.modelValue,
  (v) => {
    if (v) {
      name.value = "";
      type.value = "md";
      content.value = "";
      saving.value = false;
      nextTick(() => nameRef.value?.focus?.());
    }
  }
);

function close() {
  if (saving.value) return;
  emit("update:modelValue", false);
}

async function save() {
  if (saving.value) return;
  const title = name.value.trim();
  if (!title) {
    toast("请输入知识点标题", "error");
    return;
  }
  saving.value = true;
  try {
    const res = await createKb({ dir: props.dir || "", name: title, type: type.value, content: content.value }, { silent: true });
    if (res?.ok) {
      toast("已创建知识点");
      emit("saved", res.data);
      emit("update:modelValue", false);
    } else {
      toast(res?.error || "保存失败", "error");
    }
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.kbn-wrap {
  flex: 1;
  min-height: 0;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow: hidden;
}
.kbn-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.kbn-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
  white-space: nowrap;
}
.kbn-label-title {
  margin-left: 8px;
}
.kbn-select {
  height: 34px;
  width: 92px;
  padding: 0 8px;
  font-size: 13px;
  color: var(--text);
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  outline: none;
  cursor: pointer;
  flex-shrink: 0;
}
.kbn-input {
  flex: 1;
  min-width: 0;
  height: 34px;
  padding: 0 10px;
  font-size: 13px;
  color: var(--text);
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  outline: none;
}
.kbn-input:focus,
.kbn-select:focus {
  border-color: var(--accent-warm);
}
.kbn-editor-col {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.kbn-textarea {
  flex: 1;
  min-height: 0;
  width: 100%;
  padding: 10px 12px;
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--text);
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  outline: none;
  resize: none;
}
.kbn-textarea:focus {
  border-color: var(--accent-warm);
}
/* 富文本编辑器填满内容区 */
.kbn-editor-col :deep(.rich-editor) {
  flex: 1;
  min-height: 0;
}
.kbn-editor-col :deep(.rich-content) {
  min-height: 0;
}
.kbn-dir {
  margin-right: auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--text-tertiary);
}
.kbn-btn {
  border: 1px solid var(--border-light);
  background: var(--bg-card);
  color: var(--text);
  border-radius: var(--radius-sm);
  padding: 6px 16px;
  font-size: 12.5px;
  cursor: pointer;
}
.kbn-btn:hover {
  background: var(--bg-hover);
}
.kbn-btn-primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.kbn-btn-primary:hover {
  background: var(--accent-hover);
}
.kbn-btn:disabled {
  opacity: 0.6;
  cursor: default;
}
</style>
