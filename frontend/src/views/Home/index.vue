<template>
  <div class="home-wrap">
    <!-- 项目集筛选已下沉到 ProjectPanel 头部的下拉，原顶部横条移除 -->
    <ProjectPanel
      v-if="selSetId !== 'inbox'"
      ref="projPanel"
      :sets="sets"
      :selected-set-id="filSetId"
      :refresh-key="refreshKey"
      @open-project="$emit('open-project', $event)"
      @set-filter="onSelectSet"
      @go-calendar="() => $emit('go-calendar', selSetId)"
      @changed="load"
      @confirm-ask="onConfirm"
    />
    <!-- 临时任务面板（selSetId='inbox' 时替换项目网格） -->
    <QuickTaskPanel
      v-else
      @open-project="$emit('open-project', $event)"
      @changed="load"
    />

    <!-- 右下角功能速查入口 -->
    <CapabilityCheatSheet />
  </div>
</template>

<script setup>
import { ref, watch, onMounted } from "vue";
import { listProjectSets, deleteProjectSet } from "../../api/modules/projectSet.js";
import { deleteProject, updateProject } from "../../api/modules/project.js";
import { toast } from "../../toast.js";
import ProjectPanel from "./components/ProjectPanel.vue";
import QuickTaskPanel from "./components/QuickTaskPanel.vue";
import CapabilityCheatSheet from "../../components/CapabilityCheatSheet.vue";
import { confirmDialog } from "../../utils/confirm.js";

const emit = defineEmits(["open-project", "go-calendar"]);

// ===== State =====
const refreshKey = ref(0);
const STATE_KEY = "neo-pm-home";
function saveState(k, v) {
  try { const s = JSON.parse(localStorage.getItem(STATE_KEY) || "{}"); s[k] = v; localStorage.setItem(STATE_KEY, JSON.stringify(s)); } catch {} 
}

// ===== Data =====
const sets = ref([]);
// 当前项目集筛选：null = 全部项目（与 ProjectPanel 共用）；'inbox' 仅用于临时任务旧状态兼容
const filSetId = ref(null);
const selSetId = ref(null);
const projPanel = ref(null);

async function load() {
  const res = await listProjectSets();
  if (res && res.ok) sets.value = res.data || [];
}

async function refresh() {
  refreshKey.value++;
  await load();
  projPanel.value?.load();
}

// ProjectPanel 下拉变更（含清空为全部项目）
function onSelectSet(id) {
  const v = id || null;
  filSetId.value = v;
  selSetId.value = v;
}

// 项目集排序/新建/编辑入口随横条一同移除，这里只保留删除（列表回滚仍走 load）
// ===== Confirm（编程式：confirmDialog 统一取号，永远最顶） =====
async function onConfirm(e) {
  const ok = await confirmDialog({ message: e.message, confirmText: e.confirmText || "确认删除" });
  if (!ok) return;
  const { action, payload } = e;
  if (action === "delete-set") {
    const res = await deleteProjectSet(payload, { silent: true });
    if (res.ok) { toast("已删除"); if (selSetId.value === payload) { selSetId.value = null; projPanel.value?.setFilter(null); } load(); }
    else toast(res.error || "删除失败", "error");  // 重复 toast 被 toast.js 内容去重
  } else if (action === "delete-project") {
    const res = await deleteProject(payload, { silent: true });
    if (res.ok) { toast("已删除"); load(); projPanel.value?.load(); }
    else toast(res.error || "删除失败", "error");  // 重复 toast 被 toast.js 内容去重
  } else if (action === "archive-project") {
    const res = await updateProject(payload, { archived: true }, { silent: true });
    if (res.ok) { toast("已归档"); load(); projPanel.value?.load(); }
    else toast(res.error || "归档失败", "error");
  }
}

onMounted(async () => {
  await load();
  try {
    const s = JSON.parse(localStorage.getItem(STATE_KEY) || "{}");
    if (s.filSetId !== undefined) {
      filSetId.value = s.filSetId;
      selSetId.value = s.filSetId;
    } else if (s.selSetId !== undefined) {
      // 兼容旧存档：inbox 已无升格为筛选条件，忽略
      const v = s.selSetId === "inbox" ? null : s.selSetId;
      filSetId.value = v;
      selSetId.value = v;
    }
  } catch {}
});

watch(filSetId, (v) => saveState("filSetId", v));

defineExpose({ refresh });
</script>

<style scoped>
.home-wrap { display: flex; flex-direction: column; flex: 1; min-height: 0; }
</style>
