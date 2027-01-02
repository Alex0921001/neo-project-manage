<template>
  <!-- 仓库命令新增 / 编辑弹窗：名称、命令内容、备注 -->
  <FormDialog
    :show="modelValue"
    :title="isEdit ? '编辑命令' : '添加命令'"
    :width="460"
    :height="420"
    :form="form"
    :rules="rules"
    :saving="saving"
    @update:show="(v) => emit('update:modelValue', v)"
    @cancel="emit('update:modelValue', false)"
    @save="submit"
  >
    <el-form-item label="名称" prop="name">
      <el-input v-model="form.name" maxlength="60" show-word-limit placeholder="如：启动开发服务" />
    </el-form-item>
    <el-form-item label="命令" prop="command">
      <el-input v-model="form.command" type="textarea" :rows="3" resize="none" placeholder="如：npm run dev" />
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
import { addCodeCommand, updateCodeCommand } from "../../../../api/modules/code.js";

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  repoId: { type: String, required: true },
  // 传入要编辑的命令；为空即新增
  command: { type: Object, default: null },
});
const emit = defineEmits(["update:modelValue", "saved"]);

const isEdit = computed(() => !!props.command?.id);
const saving = ref(false);
const form = reactive({ name: "", command: "", remark: "" });
const rules = {
  name: [{ required: true, message: "请填写命令名称", trigger: "blur" }],
  command: [{ required: true, message: "请填写命令内容", trigger: "blur" }],
};

watch(
  () => props.modelValue,
  (v) => {
    if (!v) return;
    form.name = props.command?.name || "";
    form.command = props.command?.command || "";
    form.remark = props.command?.remark || "";
  }
);

async function submit() {
  if (saving.value) return;
  saving.value = true;
  try {
    const payload = { name: form.name.trim(), command: form.command.trim(), remark: form.remark.trim() };
    const res = isEdit.value
      ? await updateCodeCommand(props.repoId, props.command.id, payload, { silent: true })
      : await addCodeCommand(props.repoId, payload, { silent: true });
    if (res?.ok) {
      toast(isEdit.value ? "已保存" : "已添加");
      emit("update:modelValue", false);
      emit("saved");
    } else {
      toast(res?.error || "保存失败", "error");
    }
  } finally {
    saving.value = false;
  }
}
</script>
