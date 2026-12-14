<template>
  <!-- 全部项目页：项目集筛选下拉落在头部，驱动 ProjectPanel 的列表过滤 -->
  <ProjectPanel
    ref="panelRef"
    :sets="sets"
    :selected-set-id="setId"
    :refresh-key="refreshKey"
    @open-project="$emit('open-project', $event)"
    @set-filter="onFilterChange"
    @go-calendar="$emit('go-calendar')"
    @changed="$emit('changed')"
    @confirm-ask="$emit('confirm-ask', $event)"
  />
</template>

<script setup>
import { ref } from "vue";
import ProjectPanel from "./components/ProjectPanel.vue";

const props = defineProps({
  sets: { type: Array, default: () => [] },
  setId: { type: String, default: null },
  refreshKey: { type: Number, default: 0 },
});
const emit = defineEmits(["open-project", "go-calendar", "changed", "confirm-ask", "set-filter"]);

const panelRef = ref(null);

function onFilterChange(id) {
  emit("set-filter", id);
}

defineExpose({
  refresh: () => panelRef.value?.load(),
  setFilter: (id) => panelRef.value?.setFilter(id),
});
</script>
