<template>
  <!-- 左侧菜单栏：菜单项在上，搜索 + 展开/收起开关在下；折叠时只留图标，悬停显示文字 -->
  <aside class="hsn" :class="{ 'is-collapsed': collapsed }">
    <nav class="hsn-nav">
      <el-tooltip
        v-for="item in tabItems"
        :key="item.key"
        :content="item.tip || item.label"
        placement="right"
        :disabled="!collapsed"
        :show-after="120"
      >
        <button
          class="hsn-item"
          :class="{ active: item.key === value }"
          :title="collapsed ? undefined : item.tip || item.label"
          @click="$emit('select', item.key)"
        >
          <el-icon class="hsn-icon"><component :is="item.icon" /></el-icon>
          <span v-if="!collapsed" class="hsn-label">{{ item.label }}</span>
        </button>
      </el-tooltip>
    </nav>

    <div class="hsn-foot">
      <el-tooltip content="全局搜索（Ctrl+F）" placement="right" :disabled="!collapsed" :show-after="120">
        <button class="hsn-foot-btn" :title="collapsed ? undefined : '全局搜索（Ctrl+F）'" @click="searchShow = true">
          <el-icon class="hsn-icon"><Search /></el-icon>
          <span v-if="!collapsed" class="hsn-label">搜索</span>
        </button>
      </el-tooltip>
      <el-tooltip :content="collapsed ? '展开菜单' : '收起菜单'" placement="right" :disabled="!collapsed" :show-after="120">
        <button
          class="hsn-foot-btn"
          :title="collapsed ? undefined : '收起菜单'"
          @click="$emit('toggle')"
        >
          <el-icon class="hsn-icon">
            <Expand v-if="collapsed" />
            <Fold v-else />
          </el-icon>
          <span v-if="!collapsed" class="hsn-label">收起菜单</span>
        </button>
      </el-tooltip>
    </div>

    <!-- 全局搜索弹窗 -->
    <SearchPanel v-model="searchShow" />
  </aside>
</template>

<script setup>
import { ref, computed } from "vue";
import { Memo, Folder, User, Reading, Collection, Setting, Search, Fold, Expand, Cpu } from "@element-plus/icons-vue";
import SearchPanel from "../../../components/SearchPanel.vue";

defineProps({
  // 当前 tab key：inbox / all / customer / kb / settings
  value: { type: String, default: "all" },
  // 菜单栏是否折叠（由父级按窗口宽度自动控制 + 底部开关手动切换）
  collapsed: { type: Boolean, default: false },
});
defineEmits(["select", "toggle"]);

const tabItems = computed(() => [
  { key: "inbox", label: "临时任务", tip: "临时任务（不归属任何项目）", icon: Memo },
  { key: "all", label: "全部项目", tip: "全部项目", icon: Folder },
  { key: "customer", label: "客户管理", tip: "客户管理", icon: User },
  { key: "kb", label: "知识管理", tip: "知识管理", icon: Reading },
  { key: "dict", label: "字典管理", tip: "字典管理", icon: Collection },
  { key: "code", label: "代码仓库", tip: "代码仓库", icon: Cpu },
  { key: "settings", label: "设置", tip: "设置", icon: Setting },
]);

// ===== 全局搜索 =====
const searchShow = ref(false);
</script>

<style scoped>
.hsn {
  flex: 0 0 auto;
  width: 176px;
  display: flex;
  flex-direction: column;
  padding: 10px 8px;
  gap: 6px;
  box-sizing: border-box;
  background: var(--bg-card);
  border-right: 1px solid var(--border-light);
  overflow: hidden;
  transition: width 0.18s var(--ease-out, ease);
}
.hsn.is-collapsed {
  width: 56px;
}
.hsn-nav {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.hsn-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 36px;
  padding: 0 10px;
  border: none;
  border-radius: var(--radius-md, 8px);
  background: transparent;
  color: var(--text-secondary);
  font-size: 12.5px;
  font-weight: 500;
  font-family: inherit;
  cursor: pointer;
  text-align: left;
  white-space: nowrap;
  box-sizing: border-box;
  transition: background var(--duration-fast, 0.14s) var(--ease-out, ease), color var(--duration-fast, 0.14s) var(--ease-out, ease);
}
.hsn-item:hover {
  background: var(--bg-hover);
  color: var(--text);
}
.hsn-item.active {
  background: var(--bg-hover);
  color: var(--text);
  font-weight: 700;
}
.hsn.is-collapsed .hsn-item {
  padding: 0;
  justify-content: center;
}
.hsn-icon {
  flex: 0 0 auto;
  font-size: 16px;
}
.hsn-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.hsn-foot {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-top: 6px;
  border-top: 1px solid var(--border-light);
}
.hsn-foot-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 32px;
  padding: 0 10px;
  border: none;
  border-radius: var(--radius-md, 8px);
  background: transparent;
  color: var(--text-tertiary);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  text-align: left;
  white-space: nowrap;
  box-sizing: border-box;
  transition: background var(--duration-fast, 0.14s) var(--ease-out, ease), color var(--duration-fast, 0.14s) var(--ease-out, ease);
}
.hsn-foot-btn:hover {
  background: var(--bg-hover);
  color: var(--text);
}
.hsn.is-collapsed .hsn-foot-btn {
  padding: 0;
  justify-content: center;
}
.hsn-foot-btn .hsn-label {
  font-size: 12px;
}
</style>
