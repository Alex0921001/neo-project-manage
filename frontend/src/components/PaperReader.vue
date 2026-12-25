<template>
  <Teleport to="body">
    <div v-if="show" class="paper-reader" @click.stop>
      <!-- 鼠标移到顶部时出现的圆形 X；点击退出清屏 -->
      <button
        v-if="closeVisible"
        class="paper-close"
        title="退出清屏（ESC）"
        aria-label="退出清屏"
        @click.stop="emit('update:show', false)"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
      </button>
      <h1 class="paper-title">{{ title }}</h1>
      <div class="rich-view paper-content" v-html="contentHtml"></div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, ref, onMounted, onBeforeUnmount, watch } from "vue";
import { formatDescription } from "../utils/text.js";

const props = defineProps({
  show: { type: Boolean, default: false },
  title: { type: String, default: "" },
  // 原始富文本（未格式化）
  content: { type: String, default: "" },
});
const emit = defineEmits(["update:show"]);
const contentHtml = computed(() => formatDescription(props.content || ""));

// 鼠标移到视口顶部区域时才显示圆形关闭按钮
const closeVisible = ref(false);
function onPointerMove(e) {
  if (!props.show) return;
  closeVisible.value = e.clientY <= 88;
}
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
    closeVisible.value = false;
    if (v) {
      document.addEventListener("keydown", onKeydown, true);
      window.addEventListener("pointermove", onPointerMove);
    } else {
      document.removeEventListener("keydown", onKeydown, true);
      window.removeEventListener("pointermove", onPointerMove);
    }
  },
  { immediate: true }
);
onMounted(() => {
  if (props.show) {
    document.addEventListener("keydown", onKeydown, true);
    window.addEventListener("pointermove", onPointerMove);
  }
});
onBeforeUnmount(() => {
  document.removeEventListener("keydown", onKeydown, true);
  window.removeEventListener("pointermove", onPointerMove);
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
.paper-close {
  position: fixed;
  top: 18px;
  right: 20px;
  z-index: 100000;
  width: 36px;
  height: 36px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid #e5e7eb;
  border-radius: 50%;
  background: #fff;
  color: #4b5563;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.15);
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}
.paper-close:hover {
  background: #f3f4f6;
  border-color: #d1d5db;
  color: #111827;
}
</style>
