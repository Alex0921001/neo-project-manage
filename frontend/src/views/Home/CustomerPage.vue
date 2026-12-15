<template>
  <div class="customer-page">
    <!-- 工具栏：左新建 / 右查找 -->
    <div class="cust-toolbar">
      <button class="btn-primary" @click="openCreate">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        新建客户
      </button>
      <div class="cust-search">
        <svg class="search-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M16.5 16.5L21 21"/></svg>
        <input v-model="keyword" class="search-input" placeholder="查找客户名称 / 英文名 / 行业..." />
        <button v-if="keyword" class="search-clear" @click="keyword = ''" title="清空">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="6" y1="18" x2="18" y2="6"/></svg>
        </button>
      </div>
    </div>

    <!-- 表格：全量，无分页 -->
    <div class="cust-table-wrap">
      <table class="cust-table">
        <thead>
          <tr>
            <th class="col-name">客户名称</th>
            <th class="col-en">英文名称</th>
            <th class="col-industry">客户行业</th>
            <th class="col-stats">统计信息</th>
            <th class="col-ops">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in filtered" :key="c.id">
            <td class="col-name">
              <span class="cust-name">{{ c.name }}</span>
            </td>
            <td class="col-en">{{ c.enName || "-" }}</td>
            <td class="col-industry">
              <span v-if="c.industry" class="cust-industry">{{ c.industry }}</span>
              <span v-else class="muted">-</span>
            </td>
            <td class="col-stats">
              <button class="stat-chip" :class="{ zero: !c.fileCount }" title="查看文件" @click="openFiles(c)">
                文件 <b>{{ c.fileCount }}</b>
              </button>
              <button class="stat-chip" :class="{ zero: !c.noteCount }" title="查看备注" @click="openNotes(c)">
                备注 <b>{{ c.noteCount }}</b>
              </button>
              <button class="stat-chip" :class="{ zero: !c.projectCount }" title="查看项目" @click="openProjects(c)">
                项目 <b>{{ c.projectCount }}</b>
              </button>
            </td>
            <td class="col-ops">
              <button class="op-btn" title="编辑" @click="openEdit(c)">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button class="op-btn danger" title="删除" @click="askDelete(c)">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
              </button>
            </td>
          </tr>
        </tbody>
      </table>

      <div v-if="!loading && filtered.length === 0" class="cust-empty">
        <div class="empty-title">{{ keyword ? "没有匹配的客户" : "还没有客户" }}</div>
        <div class="empty-desc">{{ keyword ? "试试其他关键词" : "点击左上角「新建客户」开始" }}</div>
      </div>
    </div>

    <!-- 新建 / 编辑客户 -->
    <FormDialog
      v-model:show="formShow"
      :title="formMode === 'create' ? '新建客户' : '编辑客户'"
      :width="520"
      :height="460"
      :form="form"
      :rules="formRules"
      :saving="saving"
      :save-text="formMode === 'create' ? '创建' : '保存'"
      @cancel="formShow = false"
      @save="saveCustomer"
    >
      <el-form-item label="客户名称" prop="name">
        <el-input v-model="form.name" maxlength="50" show-word-limit placeholder="必填，最多 50 字" />
      </el-form-item>
      <el-form-item label="英文名称" prop="enName">
        <el-input v-model="form.enName" placeholder="可选" />
      </el-form-item>
      <el-form-item label="客户行业" prop="industry">
        <el-input v-model="form.industry" placeholder="可选" />
      </el-form-item>
    </FormDialog>

    <!-- 文件数弹窗 -->
    <CustomerFilesModal v-model="filesShow" :customer="active" />
    <!-- 备注数弹窗（便利贴） -->
    <CustomerNotesModal v-model="notesShow" :customer="active" @count-change="onNoteCountChange" />
    <!-- 项目数弹窗（时间轴） -->
    <CustomerProjectsModal v-model="projectsShow" :customer="active" @open-project="$emit('open-project', $event)" />
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, watch } from "vue";
import { listCustomers, createCustomer, updateCustomer, deleteCustomer } from "../../api/modules/customer.js";
import { toast } from "../../toast.js";
import { confirmDialog } from "../../utils/confirm.js";
import FormDialog from "../../components/FormDialog.vue";
import CustomerFilesModal from "./components/CustomerFilesModal.vue";
import CustomerNotesModal from "./components/CustomerNotesModal.vue";
import CustomerProjectsModal from "./components/CustomerProjectsModal.vue";

const emit = defineEmits(["open-project", "count-change"]);

const list = ref([]);
const keyword = ref("");
const loading = ref(true);
// 备注增删后本地同步计数，避免整表重拉
const noteDelta = ref({});

// 前端过滤：后端已全量返回，这里只做实时筛选
const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  if (!kw) return list.value;
  return list.value.filter((c) =>
    (c.name || "").toLowerCase().includes(kw) ||
    (c.enName || "").toLowerCase().includes(kw) ||
    (c.industry || "").toLowerCase().includes(kw)
  );
});

async function load() {
  loading.value = true;
  try {
    const res = await listCustomers();
    if (res?.ok) {
      list.value = res.data || [];
      // 同步顶部「客户管理」tab 的数量
      emit("count-change", list.value.length);
    } else toast(res?.error || "加载客户失败", "error");
  } finally {
    loading.value = false;
  }
}

// ===== 新建 / 编辑 =====
const formShow = ref(false);
const formMode = ref("create");
const editId = ref(null);
const saving = ref(false);
const form = reactive({ name: "", enName: "", industry: "" });
const formRules = {
  name: [{ required: true, message: "请填写客户名称", trigger: "blur" }],
};

function openCreate() {
  formMode.value = "create";
  editId.value = null;
  form.name = "";
  form.enName = "";
  form.industry = "";
  formShow.value = true;
}

function openEdit(c) {
  formMode.value = "edit";
  editId.value = c.id;
  form.name = c.name || "";
  form.enName = c.enName || "";
  form.industry = c.industry || "";
  formShow.value = true;
}

async function saveCustomer() {
  const name = form.name.trim();
  if (!name) return toast("请填写客户名称", "error");
  saving.value = true;
  try {
    const payload = { name, enName: form.enName.trim(), industry: form.industry.trim() };
    const res = formMode.value === "create"
      ? await createCustomer(payload, { silent: true })
      : await updateCustomer(editId.value, payload, { silent: true });
    if (res?.ok) {
      toast(formMode.value === "create" ? "已创建" : "已保存");
      formShow.value = false;
      await load();
    } else {
      toast(res?.error || "保存失败", "error");
    }
  } finally {
    saving.value = false;
  }
}

// ===== 删除（二次确认；被引用后端拒绝） =====
async function askDelete(c) {
  const ok = await confirmDialog({
    message: `确认删除客户「${c.name}」？${c.projectCount > 0 ? `该客户已关联 ${c.projectCount} 个项目，将无法删除。` : ""}`,
    confirmText: "确认删除",
  });
  if (!ok) return;
  const res = await deleteCustomer(c.id, { silent: true });
  if (res?.ok) {
    toast("已删除");
    await load();
  } else {
    toast(res?.error || "删除失败", "error");
  }
}

// ===== 三个统计弹窗 =====
const active = ref(null);
const filesShow = ref(false);
const notesShow = ref(false);
const projectsShow = ref(false);

function openFiles(c) { active.value = c; filesShow.value = true; }
function openNotes(c) { active.value = c; notesShow.value = true; }
function openProjects(c) { active.value = c; projectsShow.value = true; }

// 备注弹窗内增删后回写表格计数
function onNoteCountChange({ customerId, count }) {
  const target = list.value.find((x) => x.id === customerId);
  if (target) target.noteCount = count;
}

watch(keyword, () => { /* computed 已响应，保留占位便于后续加节流 */ });

onMounted(load);

defineExpose({ load });
</script>

<style scoped>
.customer-page {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 18px 22px;
  overflow: hidden;
}

/* 工具栏 */
.cust-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 14px;
  flex-shrink: 0;
}
.cust-toolbar .btn-primary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 14px;
  border: none;
  border-radius: var(--radius-md);
  background: var(--accent);
  color: #fff;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: opacity var(--duration-fast) var(--ease-out);
}
.cust-toolbar .btn-primary:hover { opacity: 0.88; }
.cust-search {
  position: relative;
  margin-left: auto;
  width: 240px;
}
.cust-search .search-icon {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-tertiary);
  pointer-events: none;
}
.cust-search .search-input {
  width: 100%;
  height: 32px;
  box-sizing: border-box;
  padding: 0 30px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  font-size: 12.5px;
  line-height: 30px;
  background: var(--bg-card);
  color: var(--text);
  outline: none;
  transition: border-color var(--duration-fast) var(--ease-out);
}
.cust-search .search-input:focus { border-color: var(--text); }
.cust-search .search-clear {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  width: 18px;
  height: 18px;
  border: none;
  background: var(--bg-hover);
  border-radius: 50%;
  cursor: pointer;
  color: var(--text-tertiary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

/* 表格 */
.cust-table-wrap {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
}
.cust-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
}
.cust-table thead th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--bg-hover);
  text-align: left;
  font-weight: 600;
  color: var(--text-secondary);
  padding: 10px 14px;
  border-bottom: 1px solid var(--border-light);
  white-space: nowrap;
}
.cust-table tbody td {
  padding: 11px 14px;
  border-bottom: 1px solid var(--border-light);
  color: var(--text);
  vertical-align: middle;
}
.cust-table tbody tr:last-child td { border-bottom: none; }
.cust-table tbody tr:hover { background: var(--bg-hover); }
.col-name { width: 26%; }
.col-en { width: 18%; }
.col-industry { width: 16%; }
.col-stats { width: 26%; }
.col-ops { width: 100px; }

.cust-name { font-weight: 600; color: var(--text); }
.cust-industry {
  display: inline-block;
  padding: 1px 8px;
  border-radius: 10px;
  background: var(--bg-hover);
  font-size: 11.5px;
  color: var(--text-secondary);
}
.muted { color: var(--text-tertiary); }

.stat-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-right: 6px;
  padding: 3px 9px;
  border: 1px solid var(--border-light);
  border-radius: 12px;
  background: var(--bg-card);
  font-size: 11.5px;
  color: var(--text-secondary);
  cursor: pointer;
  transition: all var(--duration-fast) var(--ease-out);
}
.stat-chip b { font-weight: 700; color: var(--text); font-variant-numeric: tabular-nums; }
.stat-chip:hover { border-color: var(--accent); color: var(--accent); }
.stat-chip:hover b { color: var(--accent); }
.stat-chip.zero b { color: var(--text-tertiary); }

.op-btn {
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
.op-btn:hover { background: var(--bg-hover); color: var(--text); }
.op-btn.danger:hover { background: #fdecec; color: var(--danger); }

.cust-empty {
  padding: 60px 20px;
  text-align: center;
  color: var(--text-tertiary);
}
.empty-title { font-size: 13px; font-weight: 600; color: var(--text-secondary); margin-bottom: 6px; }
.empty-desc { font-size: 12px; }
</style>
