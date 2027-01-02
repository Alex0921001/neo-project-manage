<template>
  <!-- 代码仓库小卡片：点击选中（右侧出详情列），右键出菜单 -->
  <article
    class="crc"
    :class="{ active }"
    :title="repo.path"
    @click="$emit('select')"
    @contextmenu.prevent="$emit('contextmenu', $event)"
  >
    <div class="crc-alias">{{ repo.alias }}</div>
    <div class="crc-path" :title="repo.path">{{ repo.path }}</div>

    <div v-if="hasTags" class="crc-tags">
      <span v-if="repo.projectSetName" class="crc-tag crc-tag-set" :title="`项目集：${repo.projectSetName}`">{{ repo.projectSetName }}</span>
      <span v-for="p in repo.projects" :key="'p' + p.id" class="crc-tag crc-tag-proj" :title="`项目：${p.name}`">{{ p.name }}</span>
      <span v-for="c in repo.customers" :key="'c' + c.id" class="crc-tag crc-tag-cust" :title="`客户：${c.name}`">{{ c.name }}</span>
    </div>

    <div v-if="repo.remark" class="crc-remark" :title="repo.remark">{{ repo.remark }}</div>

    <div class="crc-time">{{ timeText }}</div>
  </article>
</template>

<script setup>
import { computed } from "vue";

const props = defineProps({
  repo: { type: Object, required: true },
  active: { type: Boolean, default: false },
});
defineEmits(["select", "contextmenu"]);

const hasTags = computed(() =>
  !!(props.repo.projectSetName || props.repo.projects?.length || props.repo.customers?.length)
);

const timeText = computed(() => fmtDateTime(props.repo.createdAt));

function fmtDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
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
.crc-alias {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--text);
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
.crc-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 2px;
}
.crc-tag {
  max-width: 140px;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--bg-hover);
  color: var(--text-secondary);
  font-size: 10.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.crc-tag-set {
  background: var(--accent-subtle, var(--bg-hover));
  color: var(--text);
}
.crc-remark {
  font-size: 11.5px;
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.crc-time {
  font-size: 10.5px;
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}
</style>
