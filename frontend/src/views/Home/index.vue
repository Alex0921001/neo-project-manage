<template>
  <div ref="wrapRef" class="home-wrap">
    <!-- 左侧菜单栏：宽度不足时自动折叠，底部开关可手动展开 / 收起 -->
    <HomeSideNav
      :value="tab"
      :collapsed="collapsed"
      @select="switchTab"
      @toggle="toggleNav"
    />

    <div class="home-content">
      <!-- 临时任务页（不归属任何项目） -->
    <QuickTaskPage
      v-if="tab === 'inbox'"
      ref="quickPageRef"
      @open-project="$emit('open-project', $event)"
      @changed="onChildChanged"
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
      @go-code="openCodeFromCustomer"
    />

    <!-- 知识库页 -->
    <KnowledgePage v-else-if="tab === 'kb'" />

    <!-- 字典管理页 -->
    <DictPage v-else-if="tab === 'dict'" @changed="load" />

    <!-- 代码管理页 -->
    <CodePage
      v-else-if="tab === 'code'"
      :focus-id="codeFocusId"
      @open-project="$emit('open-project', $event)"
      @open-customer="openCustomerFromCode"
    />

      <!-- 设置页（数据目录 + 版本信息 + 数据导入导出） -->
      <SettingsPage v-else-if="tab === 'settings'" @changed="load" />
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, nextTick } from "vue";
import { listProjectSets } from "../../api/modules/projectSet.js";
import { deleteProject, updateProject } from "../../api/modules/project.js";
import { toast } from "../../toast.js";
import { confirmDialog } from "../../utils/confirm.js";
import HomeSideNav from "./components/HomeSideNav.vue";
import QuickTaskPage from "./QuickTaskPage.vue";
import AllProjectsPage from "./AllProjectsPage.vue";
import CustomerPage from "./CustomerPage.vue";
import KnowledgePage from "./KnowledgePage.vue";
import DictPage from "./DictPage.vue";
import CodePage from "./CodePage.vue";
import SettingsPage from "./SettingsPage.vue";

const emit = defineEmits(["open-project", "go-calendar"]);

// ===== 页签（四页各自独立，切换时整块挂载） =====
const TABS = ["inbox", "all", "customer", "kb", "dict", "code", "settings"];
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
const allPageRef = ref(null);
const customerPageRef = ref(null);
const quickPageRef = ref(null);

// ===== 左侧菜单栏折叠：容器宽度小于阈值自动收起，跨阈值时跟随；底部开关可手动切换 =====
const NARROW_WIDTH = 860;
const collapsed = ref(false);
const narrow = ref(false);
const wrapRef = ref(null);
let wrapObs = null;
function measureNav() {
  const el = wrapRef.value;
  if (!el) return;
  const isNarrow = el.clientWidth < NARROW_WIDTH;
  if (isNarrow !== narrow.value) {
    narrow.value = isNarrow;
    collapsed.value = isNarrow;
  }
}
function toggleNav() {
  collapsed.value = !collapsed.value;
}

async function load() {
  const res = await listProjectSets();
  if (res && res.ok) {
    sets.value = res.data || [];
  }
}

function switchTab(key) {
  if (!TABS.includes(key) || key === tab.value) return;
  // 离开代码管理页时清掉定位目标，下次从左侧菜单进入不再重复定位
  if (key !== "code") codeFocusId.value = "";
  tab.value = key;
  saveState("tab", key);
  // 字典页可能改过项目集，切回时重拉一次项目集列表
  load();
}

// 客户详情「代码仓库」页签点击 → 跳到代码管理页面并定位该仓库
const codeFocusId = ref("");
function openCodeFromCustomer(repoId) {
  codeFocusId.value = repoId || "";
  switchTab("code");
}

// 外部（项目详情「代码仓库」标签点击）→ 打开代码管理页并定位仓库
function openCode(repoId) {
  codeFocusId.value = repoId || "";
  if (tab.value !== "code") {
    tab.value = "code";
    saveState("tab", "code");
    load();
  }
}

// 代码管理详情列点击「关联客户」→ 切到客户管理并打开该客户明细
async function openCustomerFromCode(customerId) {
  if (!customerId) return;
  switchTab("customer");
  await nextTick();
  await customerPageRef.value?.openDetailById?.(customerId);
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
  if (action === "delete-project") {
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
  await nextTick();
  measureNav();
  wrapObs = new ResizeObserver(measureNav);
  if (wrapRef.value) wrapObs.observe(wrapRef.value);
  await load();
  try {
    const s = JSON.parse(localStorage.getItem(STATE_KEY) || "{}");
    if (TABS.includes(s.tab)) tab.value = s.tab;
    if (s.setFilterId !== undefined) setFilterId.value = s.setFilterId;
    // 旧存档兼容：selSetId 里如果存的是具体项目集 id，迁移到 setFilterId
    else if (s.selSetId && s.selSetId !== "inbox") setFilterId.value = s.selSetId;
  } catch { /* ignore */ }
});
onBeforeUnmount(() => wrapObs?.disconnect());

defineExpose({ refresh, customerPageRef, openCode });
</script>

<style scoped>
.home-wrap {
  display: flex;
  flex-direction: row;
  flex: 1;
  min-height: 0;
  min-width: 0;
}
.home-content {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
</style>
