<template>
  <!-- 统一刷新按钮：刷新图标 + 「刷新」文字，点击图标转一圈；样式对齐临时任务工具条按钮 -->
  <button type="button" class="refresh-btn" :disabled="loading" title="刷新" @click="onClick">
    <svg
      class="refresh-icon"
      :class="{ spin: spinning }"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2.2"
      stroke-linecap="round"
      stroke-linejoin="round"
      @animationend="spinning = false"
    >
      <polyline points="23 4 23 10 17 10" />
      <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
    </svg>
    <span>刷新</span>
  </button>
</template>

<script setup>
import { ref } from "vue";

defineProps({
  // 刷新进行中：禁用按钮防重复点击
  loading: { type: Boolean, default: false },
});
const emit = defineEmits(["click"]);

const spinning = ref(false);
function onClick() {
  spinning.value = true;
  emit("click");
}
</script>

<style scoped>
.refresh-btn {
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
.refresh-btn:hover:not(:disabled) {
  color: var(--text);
  border-color: var(--border);
  background: var(--bg-hover);
}
.refresh-btn:disabled {
  opacity: 0.55;
  cursor: default;
}
.refresh-icon {
  flex: none;
}
.refresh-icon.spin {
  animation: refresh-spin 0.5s cubic-bezier(0.4, 0, 0.2, 1) 1;
}
@keyframes refresh-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
