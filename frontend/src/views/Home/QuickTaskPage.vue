<template>
  <!-- 临时任务页：不归属任何项目，独立路由 -->
  <QuickTaskPanel
    @open-project="$emit('open-project', $event)"
    @changed="$emit('changed')"
    @count-change="$emit('count-change', $event)"
  />
</template>

<script setup>
import QuickTaskPanel from "./components/QuickTaskPanel.vue";

defineEmits(["open-project", "changed", "count-change"]);
</script>
