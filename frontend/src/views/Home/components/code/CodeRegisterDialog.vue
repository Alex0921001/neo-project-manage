<template>
  <!-- 登记代码目录：单个 / 多个文件夹共用，表格一行一个文件夹 -->
  <FloatPanel
    :model-value="modelValue"
    title="登记代码目录"
    :default-width="1000"
    :default-height="540"
    :min-width="760"
    :min-height="380"
    @update:model-value="(v) => emit('update:modelValue', v)"
  >
    <div class="crd-dlg">
      <div class="crd-dlg-tip">每个文件夹一行，确认后批量登记；已登记的目录会标灰并跳过。</div>
      <div class="crd-dlg-table-wrap">
        <table class="crd-dlg-table">
          <thead>
            <tr>
              <th class="col-alias">别名</th>
              <th class="col-set">项目集</th>
              <th class="col-proj">关联项目</th>
              <th class="col-cust">关联客户</th>
              <th class="col-remark">备注</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, i) in rows" :key="row.path" :class="{ 'is-dup': row.dup }">
              <td class="col-alias">
                <div class="crd-dlg-alias">
                  <el-input
                    v-model="row.alias"
                    size="small"
                    maxlength="60"
                    :disabled="row.dup"
                    placeholder="目录别名"
                  />
                  <span v-if="row.dup" class="crd-dlg-dup">已登记</span>
                </div>
                <div class="crd-dlg-path" :title="row.path">{{ row.path }}</div>
              </td>
              <td class="col-set">
                <el-select
                  v-model="row.projectSetId"
                  size="small"
                  clearable
                  :disabled="row.dup"
                  placeholder="可不选"
                  style="width: 100%"
                >
                  <el-option v-for="s in visibleSets(row.projectSetId)" :key="s.id" :label="s.name" :value="s.id" />
                </el-select>
              </td>
              <td class="col-proj">
                <el-select
                  v-model="row.projectIds"
                  size="small"
                  multiple
                  filterable
                  collapse-tags
                  collapse-tags-tooltip
                  :disabled="row.dup"
                  placeholder="可多选"
                  style="width: 100%"
                >
                  <el-option v-for="p in projects" :key="p.id" :label="p.name" :value="p.id" />
                </el-select>
              </td>
              <td class="col-cust">
                <el-select
                  v-model="row.customerIds"
                  size="small"
                  multiple
                  filterable
                  collapse-tags
                  collapse-tags-tooltip
                  :disabled="row.dup"
                  placeholder="可多选"
                  style="width: 100%"
                >
                  <el-option v-for="c in customers" :key="c.id" :label="c.name" :value="c.id" />
                </el-select>
              </td>
              <td class="col-remark">
                <el-input v-model="row.remark" size="small" maxlength="200" :disabled="row.dup" placeholder="可选" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="!rows.length" class="crd-dlg-empty">没有可登记的文件夹</div>
    </div>

    <template #footer>
      <button type="button" class="crd-dlg-btn" :disabled="saving" @click="emit('update:modelValue', false)">取消</button>
      <button type="button" class="crd-dlg-btn crd-dlg-btn-primary" :disabled="saving || !rows.length" @click="submit">
        {{ saving ? "登记中…" : "登记" }}
      </button>
    </template>
  </FloatPanel>
</template>

<script setup>
import { ref, watch } from "vue";
import FloatPanel from "../../../../components/FloatPanel.vue";
import { toast } from "../../../../toast.js";
import { createCodeRepos } from "../../../../api/modules/code.js";
import { listProjectSets } from "../../../../api/modules/projectSet.js";
import { listProjects } from "../../../../api/modules/project.js";
import { listCustomers } from "../../../../api/modules/customer.js";

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  // 待登记的文件夹绝对路径列表（单个 / 多个）
  paths: { type: Array, default: () => [] },
  // 已登记的路径（小写比较用），命中的行标灰并跳过
  existingPaths: { type: Array, default: () => [] },
});
const emit = defineEmits(["update:modelValue", "done"]);

const rows = ref([]);
const saving = ref(false);
const setOptions = ref([]);
const projects = ref([]);
const customers = ref([]);

function baseName(p) {
  const parts = String(p || "").split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || String(p || "");
}

function visibleSets(currentId) {
  return setOptions.value.filter((s) => s.enabled !== false || s.id === currentId);
}

async function loadOptions() {
  try {
    const [setsRes, projRes, custRes] = await Promise.all([
      listProjectSets({}, { silent: true }),
      listProjects({}, { silent: true }),
      listCustomers({}, { silent: true }),
    ]);
    if (setsRes?.ok) setOptions.value = setsRes.data || [];
    if (projRes?.ok) projects.value = projRes.data || [];
    if (custRes?.ok) customers.value = custRes.data || [];
  } catch { /* 选项加载失败不影响登记 */ }
}

watch(
  () => props.modelValue,
  (v) => {
    if (!v) return;
    const existing = new Set((props.existingPaths || []).map((p) => String(p).toLowerCase()));
    const seen = new Set();
    rows.value = (props.paths || []).map((p) => {
      const lower = String(p).toLowerCase();
      const dup = existing.has(lower) || seen.has(lower);
      seen.add(lower);
      return {
        path: p,
        alias: baseName(p),
        projectSetId: "",
        projectIds: [],
        customerIds: [],
        remark: "",
        dup,
      };
    });
    saving.value = false;
    loadOptions();
  }
);

async function submit() {
  if (saving.value) return;
  const items = rows.value
    .filter((r) => !r.dup)
    .map((r) => ({
      alias: r.alias.trim() || baseName(r.path),
      path: r.path,
      projectSetId: r.projectSetId || "",
      projectIds: [...r.projectIds],
      customerIds: [...r.customerIds],
      remark: r.remark.trim(),
    }));
  if (!items.length) {
    toast("没有可登记的文件夹（都已登记）", "error");
    return;
  }
  saving.value = true;
  try {
    const res = await createCodeRepos(items, { silent: true });
    if (!res?.ok) {
      toast(res?.error || "登记失败", "error");
      return;
    }
    const { created = [], skipped = [] } = res.data || {};
    if (created.length) toast(`已登记 ${created.length} 个目录`);
    for (const s of skipped.slice(0, 3)) toast(`跳过：${s.reason}`, "error");
    emit("update:modelValue", false);
    emit("done", res.data);
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.crd-dlg {
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  padding: 14px 16px;
  box-sizing: border-box;
  min-height: 0;
}
.crd-dlg-tip {
  flex: none;
  font-size: 12px;
  color: var(--text-tertiary);
}
.crd-dlg-table-wrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
  border: 1px solid var(--border-light);
  border-radius: 8px;
}
.crd-dlg-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  min-width: 900px;
}
.crd-dlg-table th {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 8px 10px;
  background: var(--bg-hover);
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
  text-align: left;
  white-space: nowrap;
}
.crd-dlg-table td {
  padding: 8px 10px;
  border-top: 1px solid var(--border-light);
  vertical-align: top;
}
.col-alias { width: 220px; }
.col-set { width: 150px; }
.col-proj { width: 180px; }
.col-cust { width: 180px; }
.col-remark { width: auto; }
.is-dup {
  opacity: 0.55;
}
.crd-dlg-alias {
  display: flex;
  align-items: center;
  gap: 6px;
}
.crd-dlg-dup {
  flex: none;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--bg-hover);
  font-size: 10.5px;
  color: var(--text-tertiary);
}
.crd-dlg-path {
  margin-top: 4px;
  font-family: Consolas, "Courier New", monospace;
  font-size: 11px;
  color: var(--text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.crd-dlg-empty {
  padding: 20px;
  text-align: center;
  font-size: 12px;
  color: var(--text-tertiary);
}
.crd-dlg-btn {
  height: 30px;
  padding: 0 14px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: transparent;
  color: var(--text);
  font-size: 12.5px;
  font-family: inherit;
  cursor: pointer;
}
.crd-dlg-btn:hover:not(:disabled) {
  border-color: var(--text-secondary);
}
.crd-dlg-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.crd-dlg-btn-primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.crd-dlg-btn-primary:hover:not(:disabled) {
  filter: brightness(1.06);
}
</style>
