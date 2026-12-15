<template>
  <!-- 顶部导航条：三个 tab（临时任务 / 全部项目 / 客户管理）+ 右侧图标入口 -->
  <div class="set-tabs">
    <!-- 溢出用左右箭头平移（不延长滚动条） -->
    <button v-if="canScrollLeft" class="tab-arrow" title="向左滚动" @click="scrollTabs(-1)">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
    </button>

    <div ref="tabsInnerRef" class="tabs-inner">
      <div
        v-for="item in tabItems"
        :key="item.key"
        :class="['set-tab', { active: item.key === value }]"
        :title="item.tip || item.label"
        @click="$emit('select', item.key)"
      >
        <span class="tab-label">{{ item.label }}</span>
        <span v-if="item.count !== undefined" class="tab-count">{{ item.count }}</span>
      </div>
    </div>

    <button v-if="canScrollRight" class="tab-arrow" title="向右滚动" @click="scrollTabs(1)">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
    </button>

    <div class="tabs-actions">
      <!-- 全局搜索入口 -->
      <button class="tab-manage" title="全局搜索（Ctrl+F）" @click="searchShow = true">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
      </button>
      <!-- 消息中心入口 -->
      <button class="tab-manage" title="消息中心" @click="msgShow = true">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
        <span v-if="unread > 0" class="unread-badge" :title="`${unread} 条未读消息`">{{ unread > 99 ? '99+' : unread }}</span>
      </button>
    </div>

    <!-- 消息中心弹窗 -->
    <MessageCenterPanel v-model="msgShow" @changed="loadUnread" />
    <!-- 全局搜索弹窗 -->
    <SearchPanel v-model="searchShow" />
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from "vue";
import { getUnreadCount } from "../../../api/modules/message.js";
import MessageCenterPanel from "../MessageCenterPanel.vue";
import SearchPanel from "../../../components/SearchPanel.vue";

const props = defineProps({
  // 当前 tab key：inbox / all / customer
  value: { type: String, default: "all" },
  // 临时任务未完成条数
  quickCount: { type: Number, default: 0 },
  // 全部项目总条数
  projectCount: { type: Number, default: 0 },
  // 客户总条数
  customerCount: { type: Number, default: 0 },
});
defineEmits(["select"]);

const tabItems = computed(() => [
  { key: "inbox", label: "临时任务", count: props.quickCount, tip: "临时任务（不归属任何项目）" },
  { key: "all", label: "全部项目", count: props.projectCount, tip: "全部项目" },
  { key: "customer", label: "客户管理", count: props.customerCount, tip: "客户管理" },
]);

// ===== 溢出左右箭头 =====
const tabsInnerRef = ref(null);
const canScrollLeft = ref(false);
const canScrollRight = ref(false);
let tabsObs = null;

function updateArrowState() {
  const el = tabsInnerRef.value;
  if (!el) return;
  canScrollLeft.value = el.scrollLeft > 0;
  canScrollRight.value = el.scrollWidth - el.clientWidth - el.scrollLeft > 4;
}
function scrollTabs(dir) {
  const el = tabsInnerRef.value;
  if (!el) return;
  el.scrollBy({ left: dir * Math.max(80, Math.round(el.clientWidth / 3)), behavior: "smooth" });
  setTimeout(updateArrowState, 350);
}
watch(() => props.value, () => nextTick(updateArrowState));

// ===== 消息中心 + 全局搜索 =====
const msgShow = ref(false);
const searchShow = ref(false);
const unread = ref(0);

async function loadUnread() {
  try {
    const res = await getUnreadCount({}, { silent: true });
    if (res?.ok) unread.value = res.data.unread || 0;
  } catch { /* ignore */ }
}
watch(msgShow, (v) => { if (v) loadUnread(); });

onMounted(() => {
  nextTick(updateArrowState);
  tabsObs = new ResizeObserver(updateArrowState);
  if (tabsInnerRef.value) tabsObs.observe(tabsInnerRef.value);
  loadUnread();
});
onUnmounted(() => tabsObs?.disconnect());

defineExpose({ loadUnread });
</script>

<style scoped>
.set-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 28px;
  height: 44px;
  background: var(--bg-card);
  border-bottom: 1px solid var(--border-light);
  flex-shrink: 0;
  overflow-x: auto;
}
.tabs-inner {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
}
.tab-arrow {
  width: 22px;
  height: 22px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: all var(--duration-fast) var(--ease-out);
}
.tab-arrow:hover { background: var(--bg-hover); color: var(--text); }
.set-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
  color: var(--text-secondary);
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
  user-select: none;
  transition: background var(--duration-fast) var(--ease-out), color var(--duration-fast) var(--ease-out);
}
.set-tab:hover { background: var(--bg-hover); color: var(--text); }
.set-tab.active {
  background: var(--bg-hover);
  color: var(--text);
  font-weight: 700;
}
.tab-count {
  font-size: 10.5px;
  font-weight: 600;
  color: var(--text-tertiary);
  background: var(--bg-hover);
  border-radius: var(--radius-sm);
  padding: 0 5px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
}
.set-tab.active .tab-count { background: var(--bg-hover); color: var(--text); }

.tabs-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
  flex-shrink: 0;
}
.tab-manage {
  position: relative;
  width: 26px;
  height: 26px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: all var(--duration-fast) var(--ease-out);
}
.tab-manage:hover { background: var(--bg-hover); color: var(--text); }
.unread-badge {
  position: absolute;
  top: -4px;
  right: -5px;
  min-width: 15px;
  height: 15px;
  padding: 0 4px;
  border-radius: 8px;
  background: var(--accent-warm);
  color: #fff;
  font-size: 9.5px;
  font-weight: 700;
  line-height: 15px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
  box-shadow: 0 0 0 2px var(--bg-card);
}
</style>
