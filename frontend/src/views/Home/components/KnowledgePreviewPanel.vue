<template>
  <FloatPanel
    :model-value="modelValue"
    :title="item?.name || '预览'"
    :default-width="900"
    :default-height="660"
    :min-width="560"
    :min-height="400"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="kbp-wrap">
      <div v-if="loading" class="kbp-state">
        <span class="kbp-spinner"></span>
        正在解析…
      </div>
      <div v-else-if="error" class="kbp-state kbp-error">
        <span>{{ error }}</span>
        <button class="kbp-link-btn" @click="load">重试</button>
      </div>
      <template v-else>
        <img
          v-if="item?.kind === 'image'"
          class="kbp-img"
          :src="rawUrl"
          alt=""
          @load="onMediaLoaded"
          @error="onMediaError"
        />
        <iframe
          v-else-if="item?.kind === 'pdf'"
          class="kbp-frame"
          :src="rawUrl"
          title="PDF 预览"
          @load="onMediaLoaded"
        ></iframe>
        <iframe
          v-else-if="item?.kind === 'html' && content"
          class="kbp-frame kbp-html-frame"
          sandbox=""
          :srcdoc="content.text || ''"
          title="HTML 预览"
        ></iframe>
        <div
          v-else-if="(item?.kind === 'md' || item?.kind === 'docx') && content"
          class="kbp-html"
          v-html="content.html"
        ></div>
        <pre v-else-if="(item?.kind === 'text' || item?.kind === 'json') && content" class="kbp-text">{{ content.text }}</pre>
        <div v-else-if="content?.unsupported" class="kbp-state">{{ content.message }}</div>
        <div v-else class="kbp-state">该类型暂不支持预览</div>
      </template>
    </div>
    <template #footer>
      <span class="kbp-foot-name" :title="absPath">{{ item?.name || "" }}</span>
      <button class="kbp-btn" @click="openDefault">打开文件</button>
    </template>
  </FloatPanel>
</template>

<script setup>
import { ref, computed, watch, nextTick } from "vue";
import FloatPanel from "../../../components/FloatPanel.vue";
import { readKb, kbRawUrl } from "../../../api/modules/knowledge.js";
import { openFile as openFileApi } from "../../../api/modules/file.js";
import { toast } from "../../../toast.js";

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  item: { type: Object, default: null },
  rootDir: { type: String, default: "" },
});
const emit = defineEmits(["update:modelValue"]);

const loading = ref(false);
const error = ref("");
const content = ref(null);
let reqSeq = 0;

const rawUrl = computed(() => (props.item ? kbRawUrl(props.item.rel) : ""));

const absPath = computed(() => {
  if (!props.item) return "";
  const root = String(props.rootDir || "").replace(/[\\/]+$/, "");
  const parts = String(props.item.rel || "").split("/").filter(Boolean).join("\\");
  return parts ? `${root}\\${parts}` : root;
});

watch(
  () => [props.modelValue, props.item?.rel],
  () => {
    if (props.modelValue && props.item) load();
  }
);

async function load() {
  const it = props.item;
  if (!it) return;
  const seq = ++reqSeq;
  error.value = "";
  content.value = null;
  const kind = it.kind;
  if (kind === "image" || kind === "pdf") {
    // 等媒体 onload 再撤 loading
    loading.value = true;
    return;
  }
  loading.value = true;
  const res = await readKb(it.rel, { silent: true });
  if (seq !== reqSeq) return;
  loading.value = false;
  if (res?.ok) {
    content.value = res.data;
    // html / md 立即出内容，无需等图片加载
    nextTick(() => {
      if (seq === reqSeq && (kind === "html" || kind === "md" || kind === "docx")) loading.value = false;
    });
  } else {
    error.value = res?.error || "读取文件失败";
  }
}

function onMediaLoaded() {
  loading.value = false;
}

function onMediaError() {
  loading.value = false;
  error.value = "文件加载失败，请尝试用「打开文件」查看";
}

async function openDefault() {
  if (!absPath.value) return;
  const res = await openFileApi(absPath.value);
  if (!res?.ok) toast(res?.error || "打开文件失败", "error");
}
</script>

<style scoped>
.kbp-wrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
}
.kbp-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--text-tertiary);
  font-size: 13px;
}
.kbp-error {
  color: var(--danger);
}
.kbp-link-btn {
  border: none;
  background: transparent;
  color: var(--link);
  cursor: pointer;
  font-size: 13px;
  text-decoration: underline;
}
.kbp-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid var(--border);
  border-top-color: var(--accent-warm);
  border-radius: 50%;
  animation: kbp-spin 0.8s linear infinite;
}
@keyframes kbp-spin {
  to { transform: rotate(360deg); }
}
.kbp-img {
  display: block;
  max-width: 100%;
  max-height: 100%;
  margin: auto;
  border-radius: var(--radius-sm);
  object-fit: contain;
}
.kbp-frame {
  width: 100%;
  height: 100%;
  min-height: 420px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  background: #fff;
}
.kbp-html-frame {
  flex: 1;
}
.kbp-html {
  font-size: 13.5px;
  line-height: 1.75;
  color: var(--text);
  word-break: break-word;
}
.kbp-html :deep(h1) { font-size: 20px; margin: 12px 0 8px; }
.kbp-html :deep(h2) { font-size: 17px; margin: 14px 0 6px; }
.kbp-html :deep(h3) { font-size: 15px; margin: 12px 0 6px; }
.kbp-html :deep(p) { margin: 6px 0; }
.kbp-html :deep(ul),
.kbp-html :deep(ol) { padding-left: 22px; margin: 6px 0; }
.kbp-html :deep(li) { margin: 2px 0; }
.kbp-html :deep(pre) {
  background: var(--bg-hover);
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  overflow: auto;
  font-family: var(--font-mono);
  font-size: 12.5px;
}
.kbp-html :deep(code) {
  background: var(--bg-hover);
  padding: 1px 4px;
  border-radius: 4px;
  font-family: var(--font-mono);
  font-size: 12.5px;
}
.kbp-html :deep(pre code) { background: transparent; padding: 0; }
.kbp-html :deep(blockquote) {
  border-left: 3px solid var(--border);
  padding-left: 10px;
  color: var(--text-secondary);
  margin: 6px 0;
}
.kbp-html :deep(table) {
  border-collapse: collapse;
  margin: 8px 0;
}
.kbp-html :deep(th),
.kbp-html :deep(td) {
  border: 1px solid var(--border);
  padding: 4px 8px;
  font-size: 12.5px;
}
.kbp-text {
  margin: 0;
  flex: 1;
  min-height: 0;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--text);
}
.kbp-foot-name {
  margin-right: auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--text-tertiary);
}
.kbp-btn {
  border: 1px solid var(--border-light);
  background: var(--bg-card);
  color: var(--text);
  border-radius: var(--radius-sm);
  padding: 6px 14px;
  font-size: 12.5px;
  cursor: pointer;
  transition: all var(--duration-fast) var(--ease-out);
}
.kbp-btn:hover {
  background: var(--bg-hover);
}
</style>
