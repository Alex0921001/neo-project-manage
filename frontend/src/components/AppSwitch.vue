<template>
  <!-- 全站统一开关：方圆形轨道 + 圆形滑块；开启时轨道用 --accent，滑块右移 -->
  <label class="app-switch" :class="{ 'is-disabled': disabled }">
    <input
      ref="inputRef"
      type="checkbox"
      :checked="modelValue"
      :disabled="disabled"
      @change="onChange"
    />
    <span class="app-switch-track"></span>
  </label>
</template>

<script setup>
import { ref, nextTick } from "vue";

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
});
const emit = defineEmits(["update:modelValue"]);

const inputRef = ref(null);

function onChange(e) {
  const next = !!e.target.checked;
  emit("update:modelValue", next);
  // 受控回写：父级若拒绝变更（如「至少保留 1 个可见 Tab」），把 DOM 勾选状态还原回 modelValue
  nextTick(() => {
    if (inputRef.value) inputRef.value.checked = !!props.modelValue;
  });
}
</script>

<style scoped>
.app-switch {
  position: relative;
  display: inline-block;
  flex: none;
  width: 34px;
  height: 19px;
  cursor: pointer;
  vertical-align: middle;
}
.app-switch.is-disabled {
  cursor: not-allowed;
  opacity: 0.5;
}
.app-switch input {
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
}
.app-switch-track {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  background: var(--border);
  transition: background 0.18s var(--ease-out, ease);
}
.app-switch-track::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: var(--bg-card, #fff);
  box-shadow: 0 1px 2px oklch(0 0 0 / 0.18);
  transition: transform 0.18s var(--ease-out, ease);
}
.app-switch input:checked + .app-switch-track {
  background: var(--accent);
}
.app-switch input:checked + .app-switch-track::after {
  transform: translateX(15px);
}
.app-switch input:focus-visible + .app-switch-track {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
</style>
