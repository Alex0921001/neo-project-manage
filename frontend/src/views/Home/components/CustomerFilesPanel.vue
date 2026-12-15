<template>
  <div class="cf-body">
    <!-- 工具栏：新建居左；类型下拉 + 名称筛选居右 -->
    <div class="cf-toolbar">
      <button class="cf-btn primary" :disabled="picking" @click="pickFiles">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        {{ picking ? "正在选择…" : "登记文件" }}
      </button>
      <div class="cf-filters">
        <select v-model="extFilter" class="cf-ext cf-native" title="按文件类型筛选">
          <option value="">全部类型</option>
          <option v-for="e in extOptions" :key="e.value" :value="e.value">{{ e.label }}</option>
        </select>
        <div class="cf-search">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M16.5 16.5L21 21"/></svg>
          <input v-model="nameFilter" placeholder="文件名筛选..." />
          <button v-if="nameFilter" class="cf-clear" @click="nameFilter = ''" title="清空">×</button>
        </div>
      </div>
    </div>

    <!-- 表格 -->
    <div class="cf-table-wrap">
      <table class="cf-table">
        <thead>
          <tr>
            <th class="c-name">文件名</th>
            <th class="c-ext">文件类型</th>
            <th class="c-size">文件大小</th>
            <th class="c-path">文件存放位置</th>
            <th class="c-ops">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="f in filtered" :key="f.id">
            <td class="c-name" :title="f.name">{{ f.name }}</td>
            <td class="c-ext">
              <span v-if="f.ext" class="ext-tag">{{ f.ext.toUpperCase() }}</span>
              <span v-else class="muted">-</span>
            </td>
            <td class="c-size">{{ formatSize(f.size) || "-" }}</td>
            <td class="c-path" :title="f.path">{{ f.path }}</td>
            <td class="c-ops">
              <button class="op-btn" title="打开文件" @click="openFileOf(f)">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              </button>
              <button class="op-btn" title="打开文件夹" @click="openFolderOf(f)">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h6l2 2h10v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7z"/></svg>
              </button>
              <button class="op-btn danger" title="删除" @click="askDelete(f)">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
              </button>
            </td>
          </tr>
        </tbody>
      </table>

      <div v-if="!loading && filtered.length === 0" class="cf-empty">
        {{ files.length ? "没有匹配的文件" : "还没有登记文件，点左上角「登记文件」" }}
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from "vue";
import { listCustomerFiles, addCustomerFiles, deleteCustomerFile } from "../../../api/modules/customer.js";
import { openFile as openFileApi, openFolder as openFolderApi, pickFile as pickFileApi } from "../../../api/modules/file.js";
import { toast } from "../../../toast.js";
import { confirmDialog } from "../../../utils/confirm.js";

const props = defineProps({
  customer: { type: Object, default: null },
});
const emit = defineEmits(["changed", "count-change"]);

const files = ref([]);
const loading = ref(false);
const picking = ref(false);
const extFilter = ref("");
const nameFilter = ref("");

// 类型下拉：从已登记文件里汇总实际出现过的扩展名（避免给出一堆空选项）
const extOptions = computed(() => {
  const set = new Set(files.value.map((f) => f.ext).filter(Boolean));
  return [...set].sort().map((e) => ({ value: e, label: e.toUpperCase() }));
});

// 前端筛选：类型精确匹配 + 文件名模糊（不走接口，切筛选即时响应）
const filtered = computed(() => {
  const kw = nameFilter.value.trim().toLowerCase();
  return files.value.filter((f) => {
    if (extFilter.value && f.ext !== extFilter.value) return false;
    if (kw && !(f.name || "").toLowerCase().includes(kw)) return false;
    return true;
  });
});

async function load() {
  const id = props.customer?.id;
  if (!id) return;
  loading.value = true;
  try {
    const res = await listCustomerFiles(id);
    if (res?.ok) files.value = res.data || [];
    else files.value = [];
    if (!res?.ok) toast(res?.error || "加载文件失败", "error");
    emit("count-change", files.value.length);
  } finally {
    loading.value = false;
  }
}

// 面板随客户挂载/切换自动加载（弹窗内无需外部驱动）
watch(
  () => props.customer?.id,
  (id) => {
    if (!id) return;
    extFilter.value = "";
    nameFilter.value = "";
    files.value = [];
    load();
  },
  { immediate: true }
);

/** 系统文件选择器（桌面客户端能力），支持多选 → 批量登记 */
async function pickFiles() {
  if (picking.value) return;
  picking.value = true;
  toast("正在打开系统文件选择窗口，请留意弹窗", "warn");
  let res;
  try {
    res = await pickFileApi();
  } catch (e) {
    res = { ok: false, error: e.message };
  } finally {
    picking.value = false;
  }
  if (!res?.ok) {
    toast(res?.error || "选择文件失败", "error");
    return;
  }
  // 注意：宿主 /api/pick-file 直接返回 { ok, paths }（拦截器已解包外层），不是 { ok, data: { paths } }
  const paths = (res.paths || res.data?.paths || []).map((p) => String(p || "").trim()).filter(Boolean);
  if (!paths.length) {
    toast("未选到文件路径", "warn");
    return;
  }
  const addRes = await addCustomerFiles(props.customer.id, paths.map((p) => ({ path: p })), { silent: true });
  if (addRes?.ok) {
    toast(`已登记 ${paths.length} 个文件`);
    await load();
    emit("changed");
  } else {
    toast(addRes?.error || "登记失败", "error");
  }
}

async function openFileOf(f) {
  if (!f.path) return toast("无文件路径", "error");
  const res = await openFileApi(f.path);
  if (!res?.ok) toast(res?.error || "打开失败", "error");
}

async function openFolderOf(f) {
  if (!f.path) return toast("无文件路径", "error");
  const res = await openFolderApi(f.path);
  if (!res?.ok) toast(res?.error || "打开文件夹失败", "error");
}

async function askDelete(f) {
  const ok = await confirmDialog({ message: `确认删除文件登记「${f.name}」？`, confirmText: "确认删除" });
  if (!ok) return;
  const res = await deleteCustomerFile(props.customer.id, f.id, { silent: true });
  if (res?.ok) {
    toast("已删除");
    await load();
    emit("changed");
  } else {
    toast(res?.error || "删除失败", "error");
  }
}

function formatSize(size) {
  if (size === null || size === undefined || Number.isNaN(Number(size))) return "";
  const n = Number(size);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
</script>

<style scoped>
.cf-body {
  height: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  padding: 12px 14px;
}
.cf-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  flex-shrink: 0;
}
.cf-btn.primary {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  border: none;
  border-radius: var(--radius-md);
  background: var(--accent);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.cf-btn.primary:disabled { opacity: 0.6; cursor: not-allowed; }
.cf-filters { margin-left: auto; display: flex; align-items: center; gap: 8px; }
.cf-ext { width: 120px; }
/* 原生 select：不依赖 Element Plus popper，弹窗在 FloatPanel/top-layer 里也不会被遮住 */
.cf-native {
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
.cf-native:focus { border-color: var(--text); }
.cf-search {
  position: relative;
  width: 180px;
}
.cf-search svg {
  position: absolute;
  left: 9px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-tertiary);
  pointer-events: none;
}
.cf-search input {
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
.cf-search input:focus { border-color: var(--text); }
.cf-clear {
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

.cf-table-wrap {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
}
.cf-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.cf-table thead th {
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
.cf-table tbody td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--border-light);
  vertical-align: middle;
}
.cf-table tbody tr:last-child td { border-bottom: none; }
.cf-table tbody tr:hover { background: var(--bg-hover); }
.c-name { max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.c-ext { width: 80px; }
.c-size { width: 90px; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
.c-path { max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-tertiary); font-size: 11.5px; }
.c-ops { width: 96px; white-space: nowrap; }

.ext-tag {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--bg-hover);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--text-secondary);
}
.muted { color: var(--text-tertiary); }

.op-btn {
  width: 24px;
  height: 24px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.op-btn:hover { background: var(--bg-hover); color: var(--text); }
.op-btn.danger:hover { background: #fdecec; color: var(--danger); }

.cf-empty {
  padding: 40px 20px;
  text-align: center;
  font-size: 12px;
  color: var(--text-tertiary);
}
</style>
