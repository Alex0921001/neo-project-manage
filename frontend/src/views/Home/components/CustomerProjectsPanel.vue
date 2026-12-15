<template>
  <div class="cp-body">
    <!-- 工具栏：管理项目入口 -->
    <div class="cp-toolbar">
      <span class="cp-count">共 {{ projects.length }} 个关联项目</span>
      <button class="cp-manage-btn" @click="manageShow = true">管理项目</button>
    </div>

    <div class="cp-scroll">
      <div v-if="!loading && projects.length === 0" class="cp-empty">该客户暂无关联项目，点右上角「管理项目」添加</div>

      <!-- 纵向时间轴：按开始时间倒序（后端已排好），无开始时间排最后 -->
      <div v-else class="cp-timeline">
        <div
          v-for="(p, i) in projects"
          :key="p.id"
          class="cp-item"
          :class="{ last: i === projects.length - 1 }"
        >
          <!-- 轴点 + 竖线 -->
          <div class="cp-axis">
            <span class="cp-dot" :class="`dot-${statusKey(p)}`"></span>
            <span v-if="i !== projects.length - 1" class="cp-line"></span>
          </div>

          <button class="cp-card" :title="`查看项目「${p.name}」`" @click="goProject(p)">
            <div class="cp-card-head">
              <span class="cp-name">{{ p.name }}</span>
              <span v-if="p.archived" class="cp-archived">已归档</span>
              <!-- 右上角：项目集名称 -->
              <span v-if="p.projectSetName" class="cp-set" :title="`项目集：${p.projectSetName}`">{{ p.projectSetName }}</span>
            </div>
            <div class="cp-card-meta">
              <span class="cp-date">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="2"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                {{ p.planStart || "-" }} ~ {{ p.planEnd || "-" }}
              </span>
              <span class="cp-status" :class="`st-${statusKey(p)}`">{{ p.archived ? "已归档" : p.status }}</span>
            </div>
          </button>
        </div>
      </div>
    </div>

    <CustomerProjectsManageModal
      v-model="manageShow"
      :customer="customer"
      @saved="onProjectsSaved"
    />
  </div>
</template>

<script setup>
import { ref, watch } from "vue";
import { listCustomerProjects } from "../../../api/modules/customer.js";
import { toast } from "../../../toast.js";
import CustomerProjectsManageModal from "./CustomerProjectsManageModal.vue";

const props = defineProps({
  customer: { type: Object, default: null },
});
const emit = defineEmits(["open-project", "count-change"]);

const projects = ref([]);
const loading = ref(false);
const manageShow = ref(false);

async function load() {
  const id = props.customer?.id;
  if (!id) return;
  loading.value = true;
  try {
    const res = await listCustomerProjects(id);
    if (res?.ok) projects.value = res.data || [];
    else projects.value = [];
    if (!res?.ok) toast(res?.error || "加载项目失败", "error");
    emit("count-change", { customerId: id, count: projects.value.length });
  } finally {
    loading.value = false;
  }
}

// 管理弹窗保存后：重拉时间轴（tab 计数由 count-change 同步给父级）
function onProjectsSaved() {
  load();
}

// 面板随客户挂载/切换自动加载（弹窗内无需外部驱动）
watch(
  () => props.customer?.id,
  (id) => {
    if (!id) return;
    projects.value = [];
    load();
  },
  { immediate: true }
);

/** 状态映射为 CSS 类名（颜色点用） */
function statusKey(p) {
  if (p.archived) return "archived";
  const map = { 预开始: "pre", 待开始: "todo", 进行中: "doing", 预结束: "near", 已完成: "done", 已取消: "cancel" };
  return map[p.status] || "todo";
}

function goProject(p) {
  emit("open-project", p.id);
}
</script>

<style scoped>
.cp-body {
  height: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  padding: 12px 18px 0;
  min-height: 0;
}
.cp-toolbar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}
.cp-count {
  font-size: 11.5px;
  color: var(--text-tertiary);
}
.cp-manage-btn {
  margin-left: auto;
  height: 28px;
  padding: 0 12px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: 12px;
  cursor: pointer;
  transition: all var(--duration-fast) var(--ease-out);
}
.cp-manage-btn:hover { border-color: var(--accent); color: var(--accent); }
.cp-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-bottom: 16px;
}
.cp-empty {
  padding: 60px 20px;
  text-align: center;
  font-size: 12.5px;
  color: var(--text-tertiary);
}

.cp-timeline { display: flex; flex-direction: column; }

.cp-item {
  display: flex;
  gap: 12px;
  min-height: 62px;
}
.cp-axis {
  position: relative;
  width: 14px;
  flex-shrink: 0;
  display: flex;
  justify-content: center;
  padding-top: 14px;
}
.cp-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--text-tertiary);
  box-shadow: 0 0 0 3px var(--bg-card);
  z-index: 1;
  flex-shrink: 0;
}
.dot-doing { background: #3b82f6; }
.dot-done { background: #22a06b; }
.dot-near { background: #f59e0b; }
.dot-todo, .dot-pre { background: #9ca3af; }
.dot-cancel { background: #d1d5db; }
.dot-archived { background: #cbd5e1; }

.cp-line {
  position: absolute;
  top: 23px;
  bottom: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 1px;
  background: var(--border-light);
}

.cp-card {
  flex: 1;
  min-width: 0;
  margin-bottom: 12px;
  padding: 10px 14px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  background: var(--bg-card);
  text-align: left;
  cursor: pointer;
  transition: all var(--duration-fast) var(--ease-out);
}
.cp-card:hover {
  border-color: var(--accent);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.06);
}
.cp-card-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.cp-name {
  min-width: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cp-archived {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--bg-hover);
  font-size: 10.5px;
  color: var(--text-tertiary);
}
/* 项目集名称：卡片右上角，超长截断 */
.cp-set {
  margin-left: auto;
  flex-shrink: 0;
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
.cp-card-meta {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 11.5px;
  color: var(--text-tertiary);
}
.cp-date { display: inline-flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; }
.cp-status {
  padding: 1px 8px;
  border-radius: 10px;
  font-size: 10.5px;
  font-weight: 600;
  background: var(--bg-hover);
  color: var(--text-secondary);
}
.st-doing { background: #e8f1ff; color: #2563eb; }
.st-done { background: #e7f6ee; color: #1a7f52; }
.st-near { background: #fef3e2; color: #b45309; }
.st-cancel, .st-archived { background: var(--bg-hover); color: var(--text-tertiary); }
</style>
