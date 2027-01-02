<template>
  <!-- 代码仓库小卡片（简化展示：仓库别名 + 项目集 + 路径）；点击选中（右侧出详情列），右键出菜单 -->
  <article
    class="crc"
    :class="{ active }"
    :title="repo.path"
    @click="$emit('select')"
    @contextmenu.prevent="$emit('contextmenu', $event)"
  >
    <div class="crc-top">
      <span class="crc-alias" :title="repo.alias">{{ repo.alias }}</span>
      <span v-if="repo.projectSetName" class="crc-tag" :title="`项目集：${repo.projectSetName}`">{{ repo.projectSetName }}</span>
    </div>
    <div class="crc-path" :title="repo.path">{{ repo.path }}</div>
  </article>
</template>

<script setup>
defineProps({
  repo: { type: Object, required: true },
  active: { type: Boolean, default: false },
});
defineEmits(["select", "contextmenu"]);
</script>

<style scoped>
.crc {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  background: var(--bg-card);
  cursor: pointer;
  min-width: 0;
  transition: border-color var(--duration-fast, 0.14s) var(--ease-out, ease), box-shadow var(--duration-fast, 0.14s) var(--ease-out, ease);
}
.crc:hover {
  border-color: var(--border);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.06);
}
.crc.active {
  border-color: var(--accent);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.08);
}
.crc-top {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.crc-alias {
  flex: 1;
  min-width: 0;
  font-size: 13.5px;
  font-weight: 700;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.crc-tag {
  flex: none;
  max-width: 45%;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--bg-hover);
  color: var(--text-secondary);
  font-size: 10.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.crc-path {
  font-size: 11.5px;
  color: var(--text-tertiary);
  font-family: Consolas, "Courier New", monospace;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
