<template>
  <!-- 临时任务页：不归属任何项目，独立路由 -->
  <QuickTaskPanel
    ref="panelRef"
    @open-project="$emit('open-project', $event)"
    @changed="$emit('changed')"
    @count-change="$emit('count-change', $event)"
  />
</template>

<script setup>
import { ref } from "vue";
import QuickTaskPanel from "./components/QuickTaskPanel.vue";

defineEmits(["open-project", "changed", "count-change"]);

const panelRef = ref(null);

defineExpose({
  refresh: () => panelRef.value?.refresh?.(),
  load: () => panelRef.value?.load?.(),
});
</script>
