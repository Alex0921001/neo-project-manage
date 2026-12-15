<template>
  <FloatPanel
    :model-value="modelValue"
    :title="`${customer?.name || ''} · 文件`"
    :default-width="780"
    :default-height="560"
    :min-width="560"
    :min-height="380"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <CustomerFilesPanel :customer="customer" @changed="$emit('changed')" />
  </FloatPanel>
</template>

<script setup>
import FloatPanel from "../../../components/FloatPanel.vue";
import CustomerFilesPanel from "./CustomerFilesPanel.vue";

defineProps({
  modelValue: { type: Boolean, default: false },
  customer: { type: Object, default: null },
});
defineEmits(["update:modelValue", "changed"]);
</script>
