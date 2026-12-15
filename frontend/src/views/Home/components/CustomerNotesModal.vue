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
    <CustomerNotesPanel :customer="customer" @count-change="$emit('count-change', $event)" />
  </FloatPanel>
</template>

<script setup>
import FloatPanel from "../../../components/FloatPanel.vue";
import CustomerNotesPanel from "./CustomerNotesPanel.vue";

defineProps({
  modelValue: { type: Boolean, default: false },
  customer: { type: Object, default: null },
});
defineEmits(["update:modelValue", "count-change"]);
</script>
