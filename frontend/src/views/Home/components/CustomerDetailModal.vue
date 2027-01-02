<template>
  <FloatPanel
    :model-value="modelValue"
    :title="`${display.name || '客户明细'}`"
    :default-width="1140"
    :default-height="860"
    :min-width="760"
    :min-height="560"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="cd-body">
      <!-- 上：基础信息（卡片形式） -->
      <div class="cd-card">
        <div class="cd-card-head">
          <span class="cd-name">{{ display.name || "—" }}</span>
          <span v-if="display.industry" class="cd-industry">{{ display.industry }}</span>
        </div>
        <div class="cd-fields">
          <div class="cd-field">
            <span class="cd-label">英文名称</span>
            <span class="cd-value">{{ display.enName || "—" }}</span>
          </div>
          <div class="cd-field">
            <span class="cd-label">客户行业</span>
            <span class="cd-value">{{ display.industry || "—" }}</span>
          </div>
          <div class="cd-field">
            <span class="cd-label">创建时间</span>
            <span class="cd-value">{{ fmtDate(display.createdAt) }}</span>
          </div>
        </div>
      </div>

      <!-- 中：文件 / 备注 / 项目 切换 -->
      <div class="cd-tabs">
        <button
          v-for="t in tabs"
          :key="t.key"
          :class="['cd-tab', { active: tab === t.key }]"
          @click="tab = t.key"
        >
          <span>{{ t.label }}</span>
          <span class="cd-tab-count">{{ t.count }}</span>
        </button>
      </div>

      <!-- 下：文件列表 / 备注便利贴 / 项目时间轴 -->
      <div class="cd-content">
        <CustomerFilesPanel
          v-if="tab === 'files'"
          :customer="display"
          @changed="reloadDetail"
          @count-change="onFileCountChange"
        />
        <CustomerNotesPanel
          v-else-if="tab === 'notes'"
          :customer="display"
          @count-change="onNoteCountChange"
        />
        <CustomerProjectsPanel
          v-else-if="tab === 'projects'"
          :customer="display"
          @open-project="onOpenProject"
          @count-change="onProjectCountChange"
        />
        <CustomerCodePanel v-else :repos="codeRepos" @go-code="onGoCode" />
      </div>
    </div>
  </FloatPanel>
</template>

<script setup>
import { ref, computed, watch } from "vue";
import FloatPanel from "../../../components/FloatPanel.vue";
import { getCustomer } from "../../../api/modules/customer.js";
import { listCustomerCodeRepos } from "../../../api/modules/code.js";
import CustomerFilesPanel from "./CustomerFilesPanel.vue";
import CustomerNotesPanel from "./CustomerNotesPanel.vue";
import CustomerProjectsPanel from "./CustomerProjectsPanel.vue";
import CustomerCodePanel from "./CustomerCodePanel.vue";

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  // 允许只传 { id, name } 等基础字段，弹窗打开后会补全统计与创建时间
  customer: { type: Object, default: null },
  // 打开时定位的 tab：files / notes / projects / code
  initialTab: { type: String, default: "files" },
});
const emit = defineEmits(["update:modelValue", "open-project", "count-change", "go-code"]);

const tab = ref("files");
// 详情：打开时先用传入值占位，再拉取完整信息（含统计计数）
const detail = ref({});
const display = computed(() => ({ ...(props.customer || {}), ...detail.value }));
// 「代码仓库」页签数据：关联仓库列表（点击跳转代码管理）
const codeRepos = ref([]);

const tabs = computed(() => [
  { key: "files", label: "文件", count: display.value.fileCount ?? 0 },
  { key: "notes", label: "备注", count: display.value.noteCount ?? 0 },
  { key: "projects", label: "项目", count: display.value.projectCount ?? 0 },
  { key: "code", label: "代码仓库", count: codeRepos.value.length },
]);

async function reloadDetail() {
  const id = props.customer?.id;
  if (!id) return;
  const [res, repoRes] = await Promise.all([
    getCustomer(id, { silent: true }),
    listCustomerCodeRepos(id, { silent: true }),
  ]);
  if (res?.ok && res.data) detail.value = res.data;
  codeRepos.value = repoRes?.ok ? repoRes.data || [] : [];
}

watch(
  () => props.modelValue,
  (v) => {
    if (!v) return;
    tab.value = ["files", "notes", "projects", "code"].includes(props.initialTab) ? props.initialTab : "files";
    detail.value = { ...(props.customer || {}) };
    codeRepos.value = [];
    reloadDetail();
  }
);

function onFileCountChange(count) {
  detail.value = { ...display.value, fileCount: count };
  emit("count-change", { customerId: display.value.id, field: "fileCount", count });
}
function onNoteCountChange(payload) {
  if (!payload || payload.customerId !== display.value.id) return;
  detail.value = { ...display.value, noteCount: payload.count };
  emit("count-change", { customerId: display.value.id, field: "noteCount", count: payload.count });
}
function onProjectCountChange(payload) {
  if (!payload || payload.customerId !== display.value.id) return;
  detail.value = { ...display.value, projectCount: payload.count };
  emit("count-change", { customerId: display.value.id, field: "projectCount", count: payload.count });
}

function onOpenProject(id) {
  emit("open-project", id);
  emit("update:modelValue", false);
}

// 代码仓库页签：点击仓库 → 跳转到代码管理页面并定位
function onGoCode(repoId) {
  emit("go-code", repoId);
  emit("update:modelValue", false);
}

function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
</script>

<style scoped>
.cd-body {
  height: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

/* 基础信息卡片 */
.cd-card {
  flex-shrink: 0;
  margin: 14px 16px 0;
  padding: 14px 16px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  background: var(--bg);
}
.cd-card-head {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.cd-name {
  font-size: 17px;
  font-weight: 700;
  color: var(--text);
  letter-spacing: -0.01em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cd-industry {
  flex-shrink: 0;
  padding: 1px 8px;
  border-radius: 10px;
  background: var(--bg-hover);
  font-size: 11.5px;
  color: var(--text-secondary);
}
.cd-fields {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px 16px;
  margin-top: 12px;
}
.cd-field {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.cd-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-tertiary);
  letter-spacing: 0.04em;
}
.cd-value {
  font-size: 13px;
  color: var(--text);
  line-height: 1.5;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 中部 tab */
.cd-tabs {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 2px;
  margin-top: 12px;
  padding: 0 16px;
  border-bottom: 1px solid var(--border-light);
}
.cd-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  margin-bottom: -1px;
  border: none;
  border-bottom: 2px solid transparent;
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
  background: transparent;
  cursor: pointer;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-secondary);
  font-family: inherit;
  transition: all var(--duration-fast) var(--ease-out);
}
.cd-tab:hover { background: var(--bg-hover); color: var(--text); }
.cd-tab.active {
  color: var(--text);
  font-weight: 700;
  border-bottom-color: var(--accent);
}
.cd-tab-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  padding: 0 5px;
  height: 16px;
  border-radius: var(--radius-sm);
  background: var(--bg-hover);
  color: var(--text-tertiary);
  font-size: 10px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.cd-tab.active .cd-tab-count { background: var(--border); color: var(--text); }

/* 下部内容区 */
.cd-content {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
</style>
