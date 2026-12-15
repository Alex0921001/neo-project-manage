<template>
  <FloatPanel
    :model-value="modelValue"
    :title="`${customer?.name || ''} · 管理项目`"
    :default-width="1040"
    :default-height="660"
    :min-width="760"
    :min-height="480"
    top-layer
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="cm-body">
      <!-- 工具栏：搜索 + 项目集筛选 + 状态筛选 -->
      <div class="cm-toolbar">
        <div class="cm-search">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M16.5 16.5L21 21"/></svg>
          <input v-model="keyword" placeholder="按项目名称搜索..." />
          <button v-if="keyword" class="cm-clear" title="清空" @click="keyword = ''">×</button>
        </div>
        <!-- 原生 select：不依赖 Element Plus popper，避免 top-layer 弹窗内下拉被遮住 -->
        <select v-model="setFilter" class="cm-select cm-native" title="按项目集筛选">
          <option value="">全部项目集</option>
          <option v-for="s in sets" :key="s.id" :value="s.id">{{ s.name }}</option>
          <option :value="NONE">未归类</option>
        </select>
        <select v-model="statusFilter" class="cm-select cm-native" title="按项目状态筛选">
          <option value="">全部状态</option>
          <option v-for="s in STATUS_OPTIONS" :key="s" :value="s">{{ s }}</option>
        </select>
        <span class="cm-count">已选 {{ selectedIds.length }} / 共 {{ projects.length }} 个项目</span>
      </div>

      <!-- 项目列表：勾选即关联/解除关联，保存时统一生效 -->
      <div class="cm-table-wrap">
        <table class="cm-table">
          <thead>
            <tr>
              <th class="c-check">
                <input
                  type="checkbox"
                  title="全选/取消当前筛选结果"
                  :checked="allFilteredChecked"
                  :disabled="filtered.length === 0"
                  @change="toggleAllFiltered($event.target.checked)"
                />
              </th>
              <th class="c-name">项目名称</th>
              <th class="c-date">开始时间 ~ 结束时间</th>
              <th class="c-status">项目状态</th>
              <th class="c-set">项目集</th>
              <th class="c-desc">项目描述</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="p in filtered"
              :key="p.id"
              :class="{ checked: isChecked(p.id) }"
              @click="toggle(p.id)"
            >
              <td class="c-check" @click.stop>
                <input type="checkbox" :checked="isChecked(p.id)" @change="toggle(p.id)" />
              </td>
              <td class="c-name" :title="p.name">{{ p.name }}</td>
              <td class="c-date">{{ fmtRange(p) }}</td>
              <td class="c-status">
                <span class="cm-status" :class="`st-${statusKey(p)}`">
                  <i class="cm-dot"></i>{{ p.archived ? "已归档" : p.status }}
                </span>
              </td>
              <td class="c-set">{{ setMap.get(p.projectSetId) || "—" }}</td>
              <td class="c-desc" :title="plainDesc(p)">{{ plainDesc(p) || "—" }}</td>
            </tr>
          </tbody>
        </table>
        <div v-if="!loading && filtered.length === 0" class="cm-empty">
          {{ projects.length ? "没有匹配的项目" : "暂无项目" }}
        </div>
      </div>
    </div>

    <template #footer>
      <button class="cm-btn" :disabled="saving" @click="close">取消</button>
      <button class="cm-btn primary" :disabled="saving || !dirty" @click="save">
        {{ saving ? "保存中…" : "保存" }}
      </button>
    </template>
  </FloatPanel>
</template>

<script setup>
import { ref, computed, watch } from "vue";
import FloatPanel from "../../../components/FloatPanel.vue";
import { listProjects } from "../../../api/modules/project.js";
import { listProjectSets } from "../../../api/modules/projectSet.js";
import { listCustomerProjects, listProjectCustomers, setProjectCustomers } from "../../../api/modules/customer.js";
import { richTextToPlain } from "../../../utils/text.js";
import { toast } from "../../../toast.js";

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  customer: { type: Object, default: null },
});
const emit = defineEmits(["update:modelValue", "saved"]);

const STATUS_OPTIONS = ["预开始", "待开始", "进行中", "预结束", "已完成", "已取消", "已归档"];
const NONE = "__none__";

const loading = ref(false);
const saving = ref(false);
const projects = ref([]);
const sets = ref([]);
// 打开时该客户已关联的项目 id（保存时与 selectedIds 做 diff）
const linkedIds = ref([]);
const selectedIds = ref([]);
const keyword = ref("");
const setFilter = ref("");
const statusFilter = ref("");

const setMap = computed(() => new Map(sets.value.map((s) => [s.id, s.name])));

const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return projects.value.filter((p) => {
    if (kw && !String(p.name || "").toLowerCase().includes(kw)) return false;
    if (setFilter.value === NONE) {
      if (p.projectSetId) return false;
    } else if (setFilter.value && p.projectSetId !== setFilter.value) {
      return false;
    }
    if (statusFilter.value) {
      const cur = p.archived ? "已归档" : p.status;
      if (cur !== statusFilter.value) return false;
    }
    return true;
  });
});

const allFilteredChecked = computed(
  () => filtered.value.length > 0 && filtered.value.every((p) => selectedIds.value.includes(p.id))
);

const dirty = computed(() => {
  const a = [...selectedIds.value].sort().join(",");
  const b = [...linkedIds.value].sort().join(",");
  return a !== b;
});

async function open() {
  keyword.value = "";
  setFilter.value = "";
  statusFilter.value = "";
  loading.value = true;
  projects.value = [];
  sets.value = [];
  linkedIds.value = [];
  selectedIds.value = [];
  try {
    const id = props.customer?.id;
    const [pr, sr, cr] = await Promise.all([
      listProjects({}, { silent: true }),
      listProjectSets({}, { silent: true }),
      id ? listCustomerProjects(id, { silent: true }) : Promise.resolve({ ok: true, data: [] }),
    ]);
    if (!pr?.ok) toast(pr?.error || "加载项目失败", "error");
    projects.value = pr?.ok ? pr.data || [] : [];
    sets.value = sr?.ok ? sr.data || [] : [];
    const ids = (cr?.ok ? cr.data || [] : []).map((x) => x.id);
    linkedIds.value = ids;
    selectedIds.value = [...ids];
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.modelValue,
  (v) => {
    if (v) open();
  }
);

function isChecked(id) {
  return selectedIds.value.includes(id);
}
function toggle(id) {
  const i = selectedIds.value.indexOf(id);
  if (i >= 0) selectedIds.value.splice(i, 1);
  else selectedIds.value.push(id);
}
function toggleAllFiltered(checked) {
  const ids = filtered.value.map((p) => p.id);
  if (checked) {
    selectedIds.value = [...new Set([...selectedIds.value, ...ids])];
  } else {
    const drop = new Set(ids);
    selectedIds.value = selectedIds.value.filter((id) => !drop.has(id));
  }
}

/** 单个项目：读取它当前的客户列表，追加或移除本客户后整体写回（不覆盖其他客户） */
async function syncProject(projectId, customerId, wantLink) {
  const cur = await listProjectCustomers(projectId, { silent: true });
  if (!cur?.ok) return { ok: false, error: cur?.error || "读取项目客户失败" };
  const ids = (cur.data || []).map((x) => x.id);
  const has = ids.includes(customerId);
  if (wantLink === has) return { ok: true };
  const next = wantLink ? [...ids, customerId] : ids.filter((x) => x !== customerId);
  const res = await setProjectCustomers(projectId, next, { silent: true });
  return res?.ok ? { ok: true } : { ok: false, error: res?.error || "保存失败" };
}

async function save() {
  if (saving.value || !dirty.value) return;
  const customerId = props.customer?.id;
  if (!customerId) return;
  const before = new Set(linkedIds.value);
  const after = new Set(selectedIds.value);
  const added = [...after].filter((id) => !before.has(id));
  const removed = [...before].filter((id) => !after.has(id));
  saving.value = true;
  let failed = 0;
  let lastError = "";
  try {
    for (const pid of added) {
      const r = await syncProject(pid, customerId, true);
      if (!r.ok) { failed++; lastError = r.error; }
    }
    for (const pid of removed) {
      const r = await syncProject(pid, customerId, false);
      if (!r.ok) { failed++; lastError = r.error; }
    }
  } finally {
    saving.value = false;
  }
  if (failed) {
    toast(`有 ${failed} 个项目的关联保存失败${lastError ? "：" + lastError : ""}`, "error");
    emit("saved"); // 可能部分已落库，通知父级刷新；弹窗留在原地并重新对齐
    await open();
    return;
  }
  toast(`已更新项目关联（新增 ${added.length}、移除 ${removed.length}）`);
  emit("saved");
  emit("update:modelValue", false);
}

function close() {
  emit("update:modelValue", false);
}

function fmtRange(p) {
  return `${p.planStart || "—"} ~ ${p.planEnd || "—"}`;
}
function plainDesc(p) {
  return richTextToPlain(p.description || "");
}
function statusKey(p) {
  if (p.archived) return "archived";
  const map = { 预开始: "pre", 待开始: "todo", 进行中: "doing", 预结束: "near", 已完成: "done", 已取消: "cancel" };
  return map[p.status] || "todo";
}
</script>

<style scoped>
.cm-body {
  height: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  padding: 12px 14px;
  min-height: 0;
}
.cm-toolbar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}
.cm-search {
  position: relative;
  width: 220px;
}
.cm-search svg {
  position: absolute;
  left: 9px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-tertiary);
  pointer-events: none;
}
.cm-search input {
  width: 100%;
  height: 30px;
  box-sizing: border-box;
  padding: 0 26px 0 28px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  font-size: 12px;
  line-height: 28px;
  background: var(--bg-card);
  color: var(--text);
  outline: none;
}
.cm-search input:focus { border-color: var(--text); }
.cm-clear {
  position: absolute;
  right: 5px;
  top: 50%;
  transform: translateY(-50%);
  width: 16px;
  height: 16px;
  border: none;
  border-radius: 50%;
  background: var(--bg-hover);
  color: var(--text-tertiary);
  cursor: pointer;
  line-height: 1;
}
.cm-select { width: 130px; }
/* 原生 select：不依赖 Element Plus popper，在 FloatPanel/top-layer 弹窗里也不会被遮住 */
.cm-native {
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  background: var(--bg-card);
  color: var(--text);
  font-size: 12px;
  outline: none;
  cursor: pointer;
}
.cm-native:focus { border-color: var(--text); }
.cm-count {
  margin-left: auto;
  font-size: 11.5px;
  color: var(--text-tertiary);
  white-space: nowrap;
}

.cm-table-wrap {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
}
.cm-table { width: 100%; border-collapse: collapse; font-size: 12px; table-layout: fixed; }
.cm-table thead th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--bg-hover);
  text-align: left;
  font-weight: 600;
  color: var(--text-secondary);
  padding: 8px 10px;
  border-bottom: 1px solid var(--border-light);
  white-space: nowrap;
}
.cm-table tbody td {
  padding: 7px 10px;
  border-bottom: 1px solid var(--border-light);
  vertical-align: middle;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cm-table tbody tr { cursor: pointer; }
.cm-table tbody tr:last-child td { border-bottom: none; }
.cm-table tbody tr:hover { background: var(--bg-hover); }
.cm-table tbody tr.checked { background: var(--accent-light, rgba(0, 0, 0, 0.03)); }
.cm-table input[type="checkbox"] { accent-color: var(--accent); cursor: pointer; margin: 0; vertical-align: middle; }

.c-check { width: 36px; text-align: center !important; }
.c-name { width: 190px; font-weight: 600; color: var(--text); }
.c-date { width: 168px; color: var(--text-secondary); font-variant-numeric: tabular-nums; font-size: 11.5px; }
.c-status { width: 92px; }
.c-set { width: 96px; color: var(--text-secondary); }
.c-desc { color: var(--text-tertiary); font-size: 11.5px; }

.cm-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 1px 8px;
  border-radius: 10px;
  font-size: 10.5px;
  font-weight: 600;
  background: var(--bg-hover);
  color: var(--text-secondary);
}
.cm-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex-shrink: 0; }
.st-doing { background: #e8f1ff; color: #2563eb; }
.st-done { background: #e7f6ee; color: #1a7f52; }
.st-near { background: #fef3e2; color: #b45309; }
.st-cancel, .st-archived { background: var(--bg-hover); color: var(--text-tertiary); }
.st-pre, .st-todo { background: #f1f3f5; color: #4b5563; }

.cm-empty {
  padding: 40px 20px;
  text-align: center;
  font-size: 12px;
  color: var(--text-tertiary);
}

.cm-btn {
  height: 30px;
  padding: 0 14px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: 12px;
  cursor: pointer;
}
.cm-btn:hover { background: var(--bg-hover); color: var(--text); }
.cm-btn.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
  font-weight: 600;
}
.cm-btn.primary:disabled { opacity: 0.5; cursor: not-allowed; }
.cm-btn:disabled { cursor: not-allowed; }
</style>
