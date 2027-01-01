<template>
  <div class="home-wrap">
    <!-- 顶部导航条：三个 tab + 全局搜索 / 消息中心 -->
    <HomeTopTabs
      :value="tab"
      :quick-count="quickCount"
      :project-count="projectCount"
      :customer-count="customerCount"
      @select="switchTab"
    />

    <!-- 临时任务页（不归属任何项目） -->
    <QuickTaskPage
      v-if="tab === 'inbox'"
      ref="quickPageRef"
      @open-project="$emit('open-project', $event)"
      @changed="onChildChanged"
      @count-change="quickCount = $event"
    />

    <!-- 全部项目页：项目集筛选在页内头部下拉 -->
    <AllProjectsPage
      v-else-if="tab === 'all'"
      ref="allPageRef"
      :sets="sets"
      :set-id="setFilterId"
      :refresh-key="refreshKey"
      @open-project="$emit('open-project', $event)"
      @set-filter="onSetFilter"
      @go-calendar="$emit('go-calendar')"
      @changed="onChildChanged"
      @confirm-ask="onConfirm"
    />

    <!-- 客户管理页 -->
    <CustomerPage
      v-else-if="tab === 'customer'"
      ref="customerPageRef"
      @open-project="$emit('open-project', $event)"
      @count-change="customerCount = $event"
    />

    <!-- 知识库页 -->
    <KnowledgePage v-else-if="tab === 'kb'" />

    <!-- 设置页（数据目录 + 版本信息） -->
    <SettingsPage v-else-if="tab === 'settings'" />
  </div>
</template>

<script setup>
import { ref, watch, onMounted, nextTick } from "vue";
import { listProjectSets, deleteProjectSet } from "../../api/modules/projectSet.js";
import { deleteProject, updateProject } from "../../api/modules/project.js";
import { listQuickTasks } from "../../api/modules/quickTask.js";
import { listCustomers } from "../../api/modules/customer.js";
import { toast } from "../../toast.js";
import { confirmDialog } from "../../utils/confirm.js";
import HomeTopTabs from "./components/HomeTopTabs.vue";
import QuickTaskPage from "./QuickTaskPage.vue";
import AllProjectsPage from "./AllProjectsPage.vue";
import CustomerPage from "./CustomerPage.vue";
import KnowledgePage from "./KnowledgePage.vue";
import SettingsPage from "./SettingsPage.vue";

const emit = defineEmits(["open-project", "go-calendar"]);

// ===== 页签（四页各自独立，切换时整块挂载） =====
const TABS = ["inbox", "all", "customer", "kb", "settings"];
const tab = ref("all");
const STATE_KEY = "neo-pm-home";
function saveState(k, v) {
  try {
    const s = JSON.parse(localStorage.getItem(STATE_KEY) || "{}");
    s[k] = v;
    localStorage.setItem(STATE_KEY, JSON.stringify(s));
  } catch { /* ignore */ }
}

// ===== Data =====
const sets = ref([]);
// 全部项目页的项目集筛选：null = 全部项目
const setFilterId = ref(null);
const refreshKey = ref(0);
const quickCount = ref(0);
const projectCount = ref(0);
const customerCount = ref(0);
const allPageRef = ref(null);
const customerPageRef = ref(null);
const quickPageRef = ref(null);

async function load() {
  const res = await listProjectSets();
  if (res && res.ok) {
    sets.value = res.data || [];
    projectCount.value = sets.value.reduce((sum, s) => sum + (s.projectCount || 0), 0);
  }
}

async function loadQuickCount() {
  try {
    const res = await listQuickTasks({}, { silent: true });
    if (res?.ok) quickCount.value = (res.data || []).filter((t) => t.status === "active").length;
  } catch { /* ignore */ }
}

async function loadCustomerCount() {
  try {
    const res = await listCustomers({}, { silent: true });
    if (res?.ok) customerCount.value = (res.data || []).length;
  } catch { /* ignore */ }
}

function switchTab(key) {
  if (!TABS.includes(key) || key === tab.value) return;
  tab.value = key;
  saveState("tab", key);
}

function onSetFilter(id) {
  setFilterId.value = id || null;
  saveState("setFilterId", setFilterId.value);
}

// 子页数据变更（增删改）：刷新项目集与计数
async function onChildChanged() {
  await load();
  if (tab.value === "all") allPageRef.value?.refresh();
}

async function refresh() {
  refreshKey.value++;
  await load();
  await loadQuickCount();
  await loadCustomerCount();
  // 首页用 v-show 常驻，返回首页时需主动重拉当前常驻页数据，避免停留在旧状态
  quickPageRef.value?.refresh?.();
  customerPageRef.value?.load?.();
  allPageRef.value?.refresh();
}

// ===== Confirm（编程式：confirmDialog 统一取号，永远最顶） =====
async function onConfirm(e) {
  const ok = await confirmDialog({ message: e.message, confirmText: e.confirmText || "确认删除" });
  if (!ok) return;
  const { action, payload } = e;
  if (action === "delete-set") {
    const res = await deleteProjectSet(payload, { silent: true });
    if (res.ok) {
      toast("已删除");
      if (setFilterId.value === payload) onSetFilter(null);
      load();
    } else toast(res.error || "删除失败", "error");
  } else if (action === "delete-project") {
    const res = await deleteProject(payload, { silent: true });
    if (res.ok) { toast("已删除"); load(); allPageRef.value?.refresh(); }
    else toast(res.error || "删除失败", "error");
  } else if (action === "archive-project") {
    const res = await updateProject(payload, { archived: true }, { silent: true });
    if (res.ok) { toast("已归档"); load(); allPageRef.value?.refresh(); }
    else toast(res.error || "归档失败", "error");
  }
}

onMounted(async () => {
  await load();
  await loadQuickCount();
  await loadCustomerCount();
  try {
    const s = JSON.parse(localStorage.getItem(STATE_KEY) || "{}");
    if (TABS.includes(s.tab)) tab.value = s.tab;
    if (s.setFilterId !== undefined) setFilterId.value = s.setFilterId;
    // 旧存档兼容：selSetId 里如果存的是具体项目集 id，迁移到 setFilterId
    else if (s.selSetId && s.selSetId !== "inbox") setFilterId.value = s.selSetId;
  } catch { /* ignore */ }
});

// 项目集列表变化（增删改）时刷新 tab 上的项目总数
watch(sets, (list) => {
  projectCount.value = (list || []).reduce((sum, s) => sum + (s.projectCount || 0), 0);
}, { deep: true });

defineExpose({ refresh, loadQuickCount, customerPageRef });
</script>

<style scoped>
.home-wrap {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}
</style>
