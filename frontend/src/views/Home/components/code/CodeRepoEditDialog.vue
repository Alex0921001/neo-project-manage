<template>
  <!-- 编辑代码仓库：别名 / 项目集 / 关联项目 / 关联客户 / 备注（路径只读） -->
  <FormDialog
    :show="modelValue"
    title="编辑代码仓库"
    :width="520"
    :height="600"
    :form="form"
    :rules="rules"
    :saving="saving"
    @update:show="(v) => emit('update:modelValue', v)"
    @cancel="emit('update:modelValue', false)"
    @save="submit"
  >
    <el-form-item label="别名" prop="alias">
      <el-input v-model="form.alias" maxlength="60" show-word-limit placeholder="目录别名" />
    </el-form-item>
    <el-form-item label="路径">
      <el-input :model-value="repo?.path || ''" disabled />
    </el-form-item>
    <el-form-item label="项目集">
      <el-select v-model="form.projectSetId" clearable placeholder="可不选" style="width: 100%">
        <el-option v-for="s in visibleSets" :key="s.id" :label="s.name" :value="s.id" />
      </el-select>
    </el-form-item>
    <el-form-item label="关联项目">
      <el-select
        v-model="form.projectIds"
        multiple
        filterable
        collapse-tags
        collapse-tags-tooltip
        placeholder="可多选，可不选"
        style="width: 100%"
      >
        <el-option v-for="p in projects" :key="p.id" :label="p.name" :value="p.id" />
      </el-select>
    </el-form-item>
    <el-form-item label="关联客户">
      <el-select
        v-model="form.customerIds"
        multiple
        filterable
        collapse-tags
        collapse-tags-tooltip
        placeholder="可多选，可不选"
        style="width: 100%"
      >
        <el-option v-for="c in customers" :key="c.id" :label="c.name" :value="c.id" />
      </el-select>
    </el-form-item>
    <el-form-item label="备注">
      <el-input v-model="form.remark" maxlength="200" placeholder="可选" />
    </el-form-item>
  </FormDialog>
</template>

<script setup>
import { reactive, ref, computed, watch } from "vue";
import FormDialog from "../../../../components/FormDialog.vue";
import { toast } from "../../../../toast.js";
import { updateCodeRepo } from "../../../../api/modules/code.js";
import { listProjectSets } from "../../../../api/modules/projectSet.js";
import { listProjects } from "../../../../api/modules/project.js";
import { listCustomers } from "../../../../api/modules/customer.js";

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  repo: { type: Object, default: null },
});
const emit = defineEmits(["update:modelValue", "saved"]);

const saving = ref(false);
const form = reactive({ alias: "", projectSetId: "", projectIds: [], customerIds: [], remark: "" });
const rules = {
  alias: [{ required: true, message: "请填写别名", trigger: "blur" }],
};

const setOptions = ref([]);
const projects = ref([]);
const customers = ref([]);

// 当前已选中的项目集即便已停用也保留在下拉里，避免显示成 id
const currentSetId = computed(() => props.repo?.projectSetId || "");
const visibleSets = computed(() =>
  setOptions.value.filter((s) => s.enabled !== false || s.id === currentSetId.value)
);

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
  } catch { /* 选项加载失败不阻塞字段编辑 */ }
}

watch(
  () => props.modelValue,
  (v) => {
    if (!v) return;
    const r = props.repo || {};
    form.alias = r.alias || "";
    form.projectSetId = r.projectSetId || "";
    form.projectIds = (r.projects || []).map((p) => p.id);
    form.customerIds = (r.customers || []).map((c) => c.id);
    form.remark = r.remark || "";
    loadOptions();
  }
);

async function submit() {
  if (saving.value || !props.repo?.id) return;
  const alias = form.alias.trim();
  if (!alias) {
    toast("别名不能为空", "error");
    return;
  }
  saving.value = true;
  try {
    const res = await updateCodeRepo(
      props.repo.id,
      {
        alias,
        projectSetId: form.projectSetId || "",
        projectIds: [...form.projectIds],
        customerIds: [...form.customerIds],
        remark: form.remark.trim(),
      },
      { silent: true }
    );
    if (res?.ok) {
      toast("已保存");
      emit("update:modelValue", false);
      emit("saved", res.data);
    } else {
      toast(res?.error || "保存失败", "error");
    }
  } finally {
    saving.value = false;
  }
}
</script>
