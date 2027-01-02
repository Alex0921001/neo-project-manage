<template>
  <FormDialog
    :show="show"
    :title="isCopy ? '复制项目' : (isEdit ? '编辑项目' : '新建项目')"
    :width="800"
    :height="isCopy ? 780 : 700"
    :form="form"
    :rules="rules"
    :saving="saving"
    :save-text="isCopy ? '复制' : (isEdit ? '保存' : '创建')"
    @update:show="(v) => { if (!v) $emit('close') }"
    @cancel="$emit('close')"
    @save="submit"
  >
    <!-- 第一行：名称 + 项目客户（各占一半） -->
    <div class="form-row">
      <el-form-item label="名称" prop="name">
        <el-input v-model="form.name" placeholder="项目名称" maxlength="20" show-word-limit />
      </el-form-item>
      <!-- 项目客户：多选下拉，可筛选可清空，非必填 -->
      <el-form-item label="项目客户">
        <el-select
          v-model="form.customerIds"
          multiple
          filterable
          clearable
          collapse-tags
          collapse-tags-tooltip
          placeholder="选择关联客户（可不选）"
          style="width: 100%"
        >
          <el-option v-for="c in customers" :key="c.id" :label="c.name" :value="c.id">
            <span class="cust-opt-name">{{ c.name }}</span>
            <span v-if="c.enName" class="cust-opt-en">{{ c.enName }}</span>
          </el-option>
        </el-select>
      </el-form-item>
    </div>

    <!-- 第二行：项目集 + 状态 -->
    <div class="form-row">
      <el-form-item label="项目集">
        <el-select v-model="form.projectSetId" placeholder="请选择项目集（可不选）" clearable style="width: 100%">
          <el-option label="未归类" value="" />
          <el-option v-for="s in selectableSets" :key="s.id" :label="s.name" :value="s.id" />
        </el-select>
      </el-form-item>
      <el-form-item label="状态">
        <el-select v-model="form.status" style="width: 100%">
          <el-option label="预开始" value="预开始" />
          <el-option label="待开始" value="待开始" />
          <el-option label="进行中" value="进行中" />
          <el-option label="预结束" value="预结束" />
          <el-option label="已完成" value="已完成" />
          <el-option label="已取消" value="已取消" />
        </el-select>
      </el-form-item>
    </div>

    <!-- 代码仓库：多选，可筛选可清空，非必填 -->
    <el-form-item label="代码仓库">
      <el-select
        v-model="form.codeRepoIds"
        multiple
        filterable
        clearable
        collapse-tags
        collapse-tags-tooltip
        placeholder="选择关联代码仓库（可不选）"
        style="width: 100%"
      >
        <el-option v-for="r in codeRepos" :key="r.id" :label="r.alias" :value="r.id">
          <span class="cust-opt-name">{{ r.alias }}</span>
          <span class="cust-opt-en">{{ r.path }}</span>
        </el-option>
      </el-select>
    </el-form-item>

    <!-- 第三行：计划周期 + 成员 -->
    <div class="form-row">
      <el-form-item label="计划周期">
        <el-date-picker
          v-model="planRangeVal"
          type="daterange"
          value-format="YYYY-MM-DD"
          range-separator="至"
          start-placeholder="计划开始"
          end-placeholder="计划结束"
          style="width: 100%"
        />
        <div v-if="dateRangeErr" class="field-err">结束日期不能早于开始日期</div>
      </el-form-item>
      <el-form-item label="成员">
        <MemberSelect v-model="form.members" />
      </el-form-item>
    </div>

    <!-- 第四行：描述（form-stretch：撑满剩余高度） -->
    <el-form-item label="描述" class="form-stretch">
      <el-input
        v-model="form.description"
        type="textarea"
        :rows="4"
        resize="none"
        placeholder="一句话描述项目目标（可选）"
      />
    </el-form-item>

    <!-- 复制模式：选择要复制的内容 -->
    <el-form-item v-if="isCopy" label="复制内容">
      <div class="copy-options">
        <label v-for="opt in COPY_ITEMS" :key="opt.key" class="copy-opt">
          <input type="checkbox" v-model="copyOptions[opt.key]" />
          <span>{{ opt.label }}</span>
        </label>
      </div>
    </el-form-item>
  </FormDialog>
</template>

<script setup>
import { ref, reactive, computed, watch } from "vue";
import { normalizeRichText, richTextToPlainKeepBreaks } from "../../../utils/text.js";
import MemberSelect from "../../../components/MemberSelect.vue";
import FormDialog from "../../../components/FormDialog.vue";
import { listCustomers, listProjectCustomers } from "../../../api/modules/customer.js";
import { listCodeRepos, listProjectCodeRepos } from "../../../api/modules/code.js";

const props = defineProps({
  show: Boolean,
  mode: { type: String, default: "create" }, // "create" | "edit" | "copy"
  data: { type: Object, default: null },
  defaultSetId: { type: String, default: "" },
  sets: { type: Array, default: () => [] },
});
const emit = defineEmits(["close", "save"]);

const isEdit = computed(() => props.mode === "edit");
const isCopy = computed(() => props.mode === "copy");
// 停用的项目集不出现在下拉中；当前项目已选中的那条保留，避免编辑时显示成 id
const selectableSets = computed(() =>
  (props.sets || []).filter((s) => s.enabled !== false || s.id === form.projectSetId)
);

/** 复制模式下的内容勾选（默认全选） */
const copyOptions = reactive({
  tasks: true,
  requirements: true,
  plans: true,
  verifications: true,
  files: true,
  notes: true,
});

/** 复选项目定义（顺序即界面展示顺序） */
const COPY_ITEMS = [
  { key: "tasks", label: "任务" },
  { key: "requirements", label: "需求" },
  { key: "plans", label: "方案" },
  { key: "verifications", label: "验证" },
  { key: "files", label: "文件" },
  { key: "notes", label: "备注" },
];

const saving = ref(false);
const form = reactive({
  id: "", name: "", description: "", planStart: "", planEnd: "",
  status: "待开始", projectSetId: "", members: [], customerIds: [], codeRepoIds: [],
});

// 代码仓库下拉数据
const codeRepos = ref([]);
async function loadCodeRepos() {
  try {
    const res = await listCodeRepos({ silent: true });
    if (res?.ok) codeRepos.value = res.data || [];
  } catch { /* 不阻碍表单可用性 */ }
}

/** 编辑/复制时预填已关联代码仓库：详情带 codeRepoIds 直接用；列表数据没有时再回退拉取 */
async function prefillCodeRepos(projectId, knownIds) {
  if (Array.isArray(knownIds)) { form.codeRepoIds = [...knownIds]; return; }
  if (!projectId) { form.codeRepoIds = []; return; }
  try {
    const res = await listProjectCodeRepos(projectId, { silent: true });
    form.codeRepoIds = res?.ok ? (res.data || []).map((r) => r.id) : [];
  } catch { form.codeRepoIds = []; }
}

// 客户下拉数据：弹窗打开时拉取（全量，数量不大）
const customers = ref([]);
async function loadCustomers() {
  try {
    const res = await listCustomers({}, { silent: true });
    if (res?.ok) customers.value = res.data || [];
  } catch { /* 不阻碍表单可用性，静默失败 */ }
}

/** 编辑/复制时预填已关联客户：详情已带 customerIds，直接用；展平到旧接口时再回退拉取 */
async function prefillCustomers(projectId, knownIds) {
  if (Array.isArray(knownIds)) { form.customerIds = [...knownIds]; return; }
  if (!projectId) { form.customerIds = []; return; }
  try {
    const res = await listProjectCustomers(projectId, { silent: true });
    form.customerIds = res?.ok ? (res.data || []).map((c) => c.id) : [];
  } catch { form.customerIds = []; }
}

const rules = {
  name: [
    { required: true, message: "请填写项目名称", trigger: "blur" },
    { min: 1, max: 20, message: "名称限 1-20 个字符", trigger: "blur" },
  ],
};

// 计划周期 range 绑定：同步到 form.planStart / form.planEnd
const planRangeVal = ref([]);
watch(planRangeVal, (v) => {
  form.planStart = v?.[0] || "";
  form.planEnd = v?.[1] || "";
});

// 日期范围校验
const dateRangeErr = computed(() => {
  if (!form.planStart || !form.planEnd) return false;
  return form.planEnd < form.planStart;
});

watch(() => props.show, (v) => {
  if (v) {
    if (isEdit.value && props.data) {
      const d = props.data;
      form.id = d.id;
      form.name = d.name;
      form.description = richTextToPlainKeepBreaks(d.description || "");
      form.planStart = d.planStart || "";
      form.planEnd = d.planEnd || "";
      planRangeVal.value = form.planStart || form.planEnd
        ? [form.planStart || null, form.planEnd || null]
        : [];
      // 防御：状态不在合法选项内时 fallback 到 "待开始"，避免 select 显示空白
      form.status = ["预开始", "待开始", "进行中", "预结束", "已完成", "已取消"].includes(d.status) ? d.status : "待开始";
      form.projectSetId = d.projectSetId || "";
      form.members = Array.isArray(d.members) ? [...d.members] : [];
      // 编辑：优先用详情回传的 customerIds（后端 getProject 已带上）
      form.customerIds = [];
      prefillCustomers(d.id, d.customerIds);
      form.codeRepoIds = [];
      prefillCodeRepos(d.id, d.codeRepoIds);
    } else if (isCopy.value && props.data) {
      // 复制：所有字段预填源项目，名称追加「副本」，状态回到待开始
      const d = props.data;
      form.id = "";
      form.name = `${d.name || ""} 副本`.slice(0, 20);
      form.description = richTextToPlainKeepBreaks(d.description || "");
      form.planStart = d.planStart || "";
      form.planEnd = d.planEnd || "";
      planRangeVal.value = form.planStart || form.planEnd
        ? [form.planStart || null, form.planEnd || null]
        : [];
      form.status = "待开始";
      form.projectSetId = d.projectSetId || "";
      form.members = Array.isArray(d.members) ? [...d.members] : [];
      // 复制：拷贝源项目的客户关联
      form.customerIds = [];
      prefillCustomers(d.id, d.customerIds);
      form.codeRepoIds = [];
      prefillCodeRepos(d.id, d.codeRepoIds);
      copyOptions.tasks = true;
      copyOptions.requirements = true;
      copyOptions.plans = true;
      copyOptions.verifications = true;
      copyOptions.files = true;
      copyOptions.notes = true;
    } else {
      form.id = "";
      form.name = "";
      form.description = "";
      form.planStart = "";
      form.planEnd = "";
      planRangeVal.value = [];
      form.status = "待开始";
      form.projectSetId = props.defaultSetId;
      form.members = [];
      form.customerIds = [];
      form.codeRepoIds = [];
    }
    // 打开即刷新客户选项（新增客户后重开弹窗能看到）
    loadCustomers();
    loadCodeRepos();
  }
});

async function submit() {
  if (dateRangeErr.value) return;
  saving.value = true;
  try {
    const payload = {
      id: form.id,
      name: form.name.trim(),
      description: normalizeRichText(form.description),
      planStart: form.planStart,
      planEnd: form.planEnd,
      status: form.status,
      projectSetId: form.projectSetId,
      members: [...new Set(form.members.map((m) => String(m).trim()).filter(Boolean))],
      customerIds: [...form.customerIds],
      codeRepoIds: [...form.codeRepoIds],
    };
    if (isCopy.value) payload.copy = { ...copyOptions };
    emit("save", payload);
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.form-row {
  display: flex;
  gap: 14px;
}
.form-row .el-form-item {
  flex: 1;
  min-width: 0;
}
.cust-opt-name { float: left; }
.cust-opt-en {
  float: right;
  margin-left: 12px;
  color: var(--text-tertiary);
  font-size: 11.5px;
}
.field-err {
  margin-top: 6px;
  font-size: 12px;
  color: var(--danger);
}

/* 复制内容勾选项：横向排列，项间留出呼吸感 */
.copy-options {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 32px;
  padding: 2px 0;
}

.copy-opt {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 3px 0;
  font-size: 13px;
  color: var(--text);
  cursor: pointer;
  user-select: none;
  transition: color 0.15s var(--ease-out, ease);
}

.copy-opt:hover {
  color: var(--accent);
}

.copy-opt input {
  width: 15px;
  height: 15px;
  margin: 0;
  cursor: pointer;
  accent-color: var(--accent);
}
</style>
