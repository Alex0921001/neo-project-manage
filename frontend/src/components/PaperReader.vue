<template>
  <Teleport to="body">
    <div v-if="show" class="paper-reader" @click.stop>
      <h1 class="paper-title">{{ title }}</h1>
      <div class="rich-view paper-content" v-html="contentHtml"></div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, onMounted, onBeforeUnmount, watch } from "vue";
import { formatDescription } from "../utils/text.js";

const props = defineProps({
  show: { type: Boolean, default: false },
  title: { type: String, default: "" },
  // 原始富文本（未格式化）
  content: { type: String, default: "" },
});
const emit = defineEmits(["update:show"]);
const contentHtml = computed(() => formatDescription(props.content || ""));

// ESC 只退出清屏阅读，回到背后仍保持原状的普通弹窗；捕获阶段阻断，避免同时触发普通弹窗关闭
function onKeydown(e) {
  if (!props.show || e.key !== "Escape") return;
  e.preventDefault();
  e.stopPropagation();
  emit("update:show", false);
}
watch(
  () => props.show,
  (v) => {
    if (v) document.addEventListener("keydown", onKeydown, true);
    else document.removeEventListener("keydown", onKeydown, true);
  },
  { immediate: true }
);
onMounted(() => {
  if (props.show) document.addEventListener("keydown", onKeydown, true);
});
onBeforeUnmount(() => {
  document.removeEventListener("keydown", onKeydown, true);
});
</script>

<style scoped>
.paper-reader {
  position: fixed;
  inset: 0;
  z-index: 99999;
  box-sizing: border-box;
  background: #fff;
  color: #1f2937;
  overflow-y: auto;
  padding: 48px 64px 72px;
  font-family: inherit;
}
.paper-title {
  margin: 0 0 24px;
  font-size: 30px;
  font-weight: 700;
  line-height: 1.4;
  color: #111827;
  white-space: normal;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.paper-content {
  font-size: 15px;
  line-height: 1.85;
  color: #1f2937;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.paper-content :deep(img) {
  max-width: 100%;
  max-height: none;
  height: auto;
  width: auto;
}
</style>
