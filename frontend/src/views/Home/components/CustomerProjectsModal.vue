<template>
  <FloatPanel
    :model-value="modelValue"
    :title="`${customer?.name || ''} · 项目`"
    :default-width="680"
    :default-height="560"
    :min-width="480"
    :min-height="360"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <CustomerProjectsPanel :customer="customer" @open-project="onOpenProject" />
  </FloatPanel>
</template>

<script setup>
import FloatPanel from "../../../components/FloatPanel.vue";
import CustomerProjectsPanel from "./CustomerProjectsPanel.vue";

defineProps({
  modelValue: { type: Boolean, default: false },
  customer: { type: Object, default: null },
});
const emit = defineEmits(["update:modelValue", "open-project"]);

function onOpenProject(id) {
  emit("open-project", id);
  emit("update:modelValue", false);
}
</script>
