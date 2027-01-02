<template>
  <!-- 仓库命令新增 / 编辑弹窗：名称、命令内容、备注 + 常用命令快捷填入 -->
  <FormDialog
    :show="modelValue"
    :title="isEdit ? '编辑命令' : '添加命令'"
    :width="460"
    :height="540"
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

    <!-- 常用命令（字典内置分类 command_preset）：按钮显示字典值（命令内容），点击后名称/命令/备注都用字典填充 -->
    <div v-if="presets.length" class="cmd-presets">
      <div class="cmd-presets-title">常用命令（点击填入，在字典管理「常用命令」里维护）</div>
      <div class="cmd-presets-list">
        <button
          v-for="p in presets"
          :key="p.id"
          type="button"
          class="cmd-preset"
          :title="p.remark || p.name"
          @click="applyPreset(p)"
        >
          <code>{{ p.value }}</code>
        </button>
      </div>
    </div>
  </FormDialog>
</template>

<script setup>
import { reactive, ref, computed, watch } from "vue";
import FormDialog from "../../../../components/FormDialog.vue";
import { toast } from "../../../../toast.js";
import { addCodeCommand, updateCodeCommand } from "../../../../api/modules/code.js";
import { listDictItems } from "../../../../api/modules/dict.js";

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

// 常用命令：来自字典内置分类 command_preset（value = 命令内容，name = 命令名称，remark = 备注），只取启用的
const COMMAND_PRESET_CATEGORY_ID = "command_preset";
const presets = ref([]);
async function loadPresets() {
  try {
    const res = await listDictItems({ categoryId: COMMAND_PRESET_CATEGORY_ID }, { silent: true });
    if (res?.ok) presets.value = (res.data || []).filter((i) => i.enabled !== false);
  } catch { /* 拉不到常用命令不影响手动填写 */ }
}

// 点击常用命令：命令栏填字典值，名称 / 备注用字典名称与字典备注覆盖
function applyPreset(p) {
  form.command = p.value;
  form.name = p.name;
  form.remark = p.remark || "";
}

watch(
  () => props.modelValue,
  (v) => {
    if (!v) return;
    form.name = props.command?.name || "";
    form.command = props.command?.command || "";
    form.remark = props.command?.remark || "";
    loadPresets();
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

<style scoped>
.cmd-presets {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 4px 0 2px;
}
.cmd-presets-title {
  font-size: 11.5px;
  color: var(--text-tertiary);
}
.cmd-presets-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.cmd-preset {
  padding: 3px 8px;
  border: 1px solid var(--border-light);
  border-radius: 6px;
  background: transparent;
  cursor: pointer;
  font-family: inherit;
  transition: all var(--duration-fast, 0.14s) ease;
}
.cmd-preset code {
  font-family: Consolas, "Courier New", monospace;
  font-size: 11.5px;
  color: var(--text-secondary);
}
.cmd-preset:hover {
  border-color: var(--accent);
  background: var(--bg-hover);
}
.cmd-preset:hover code {
  color: var(--text);
}
</style>
