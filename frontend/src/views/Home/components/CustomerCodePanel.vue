<template>
  <!-- 客户详情「代码仓库」页签：关联仓库列表，点击跳到代码管理页面并定位该仓库 -->
  <div class="cc-body">
    <div class="cc-toolbar">
      <span class="cc-count">共 {{ repos.length }} 个关联代码仓库</span>
    </div>
    <div class="cc-scroll">
      <div v-if="!repos.length" class="cc-empty">该客户暂无关联代码仓库，可在客户编辑里选择代码仓库</div>
      <div v-else class="cc-list">
        <button
          v-for="r in repos"
          :key="r.id"
          type="button"
          class="cc-card"
          :title="`到代码管理查看「${r.alias}」`"
          @click="$emit('go-code', r.id)"
        >
          <div class="cc-card-head">
            <span class="cc-name">{{ r.alias }}</span>
            <span v-if="r.projectSetName" class="cc-set">{{ r.projectSetName }}</span>
          </div>
          <div class="cc-path" :title="r.path">{{ r.path }}</div>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
defineProps({
  repos: { type: Array, default: () => [] },
});
defineEmits(["go-code"]);
</script>

<style scoped>
.cc-body {
  height: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  padding: 12px 18px 0;
  min-height: 0;
}
.cc-toolbar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}
.cc-count {
  font-size: 11.5px;
  color: var(--text-tertiary);
}
.cc-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-bottom: 16px;
}
.cc-empty {
  padding: 60px 20px;
  text-align: center;
  font-size: 12.5px;
  color: var(--text-tertiary);
}
.cc-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 10px;
}
.cc-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 14px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  background: var(--bg-card);
  text-align: left;
  cursor: pointer;
  min-width: 0;
  font-family: inherit;
  transition: all var(--duration-fast, 0.14s) var(--ease-out, ease);
}
.cc-card:hover {
  border-color: var(--accent);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.06);
}
.cc-card-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.cc-name {
  min-width: 0;
  flex: 1;
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cc-set {
  flex: none;
  max-width: 40%;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--bg-hover);
  font-size: 10.5px;
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cc-path {
  font-size: 11.5px;
  color: var(--text-tertiary);
  font-family: Consolas, "Courier New", monospace;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
