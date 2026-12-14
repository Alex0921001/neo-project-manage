<template>
  <!-- 项目集管理弹窗：列表 + 拖拽排序 + 快捷增删改（从原 ProjectSetTabs 抽出，供项目面板头部入口使用） -->
  <FloatPanel
    :model-value="modelValue"
    title="管理项目集"
    :default-width="480"
    :default-height="520"
    :min-width="380"
    :min-height="340"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="mgr-body">
      <div class="mgr-list">
        <draggable
          :list="mgrSets"
          item-key="id"
          ghost-class="mgr-ghost"
          :animation="150"
          :force-fallback="true"
          fallback-on-body
          fallback-tolerance="8"
          @end="onDragEnd"
          class="mgr-drag"
        >
          <template #item="{ element }">
            <div class="mgr-row">
              <el-input
                v-if="mgrEditId === element.id"
                v-model="mgrEditName"
                size="small"
                maxlength="10"
                class="mgr-edit"
                @keyup.enter="saveEdit(element)"
                @keyup.esc="mgrEditId = null"
                @blur="saveEdit(element)"
              />
              <span v-else class="mgr-name">{{ element.name }}</span>
              <span class="mgr-count">{{ element.projectCount }} 项目</span>
              <div class="mgr-ops">
                <button class="mgr-op" title="编辑" @click="startEdit(element)">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                </button>
                <button class="mgr-op mgr-danger" title="删除" @click="delSet(element)">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
              </div>
            </div>
          </template>
        </draggable>
        <div v-if="!mgrSets.length" class="mgr-empty">还没有项目集，在下方输入名称回车新增</div>
      </div>
      <div class="mgr-add">
        <el-input
          v-model="mgrName"
          placeholder="输入项目集名称，回车立即新增"
          maxlength="10"
          clearable
          @keyup.enter="addSet"
        />
      </div>
    </div>
  </FloatPanel>
</template>

<script setup>
import { ref, watch } from "vue";
import draggable from "vuedraggable";
import FloatPanel from "../../../components/FloatPanel.vue";
import { createProjectSet, updateProjectSet, reorderProjectSets } from "../../../api/modules/projectSet.js";
import { toast } from "../../../toast.js";

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  sets: { type: Array, default: () => [] },
});
const emit = defineEmits(["update:modelValue", "changed", "confirm-ask"]);

// 弹窗内可拖拽副本；顺序权威源仍是父级 sets（经 reorder 落库后回流）
const mgrSets = ref([]);
const mgrName = ref("");
const mgrEditId = ref(null);
const mgrEditName = ref("");
const saving = ref(false);

// 打开时快照；父级 sets 变化（增删改成功 → changed → 父级重载）时同步，不关弹窗
watch(
  () => [props.modelValue, props.sets],
  () => {
    if (!props.modelValue) return;
    const keepEdit = mgrEditId.value;
    mgrSets.value = props.sets.map((s) => ({ ...s }));
    if (keepEdit && !props.sets.some((s) => s.id === keepEdit)) mgrEditId.value = null;
  },
  { deep: true }
);

function onDragEnd() {
  const ids = mgrSets.value.map((s) => s.id);
  reorderProjectSets({ ids }, { silent: true }).then((res) => {
    if (!res?.ok) toast(res?.error || "排序保存失败", "error");
    emit("changed");
  });
}

function startEdit(s) {
  mgrEditId.value = s.id;
  mgrEditName.value = s.name;
}

async function saveEdit(s) {
  if (mgrEditId.value !== s.id) return;
  const name = mgrEditName.value.trim();
  mgrEditId.value = null;
  if (!name || name === s.name) return;
  if (props.sets.some((x) => x.id !== s.id && x.name.trim() === name)) {
    return toast(`项目集名称「${name}」已被其他项目集使用`, "error");
  }
  saving.value = true;
  try {
    const res = await updateProjectSet(s.id, { name }, { silent: true });
    if (res.ok) toast("已更新");
    else toast(res.error || "更新失败", "error");
    emit("changed");
  } finally {
    saving.value = false;
  }
}

// 删除仍走全局 ConfirmModal（与项目删除位置一致）
function delSet(s) {
  if (s.projectCount > 0) {
    toast(`"${s.name}"下还有 ${s.projectCount} 个项目，无法删除`, "error");
    return;
  }
  emit("confirm-ask", { message: `确认删除项目集「${s.name}」？`, action: "delete-set", payload: s.id });
}

async function addSet() {
  const name = mgrName.value.trim();
  if (!name) return toast("请填写名称", "error");
  if (name.length > 10) return toast("名称最多10字", "error");
  if (props.sets.some((s) => s.name.trim() === name)) return toast(`项目集名称「${name}」已存在`, "error");
  saving.value = true;
  try {
    const res = await createProjectSet({ name }, { silent: true });
    if (res.ok) {
      toast("已创建");
      mgrName.value = "";
      emit("changed");
    } else toast(res.error || "创建失败", "error");
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.mgr-body {
  height: 100%;
  box-sizing: border-box;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
}
.mgr-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  margin-bottom: 12px;
}
.mgr-drag { cursor: grab; }
.mgr-drag:active { cursor: grabbing; }
.mgr-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 8px;
  border-radius: var(--radius-md);
}
.mgr-row:hover { background: var(--bg-hover); }
.mgr-ghost { opacity: 0.4; background: var(--bg-hover); }
.mgr-edit { flex: 1; min-width: 0; }
.mgr-name {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  font-weight: 500;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mgr-count { font-size: 11px; color: var(--text-tertiary); flex-shrink: 0; }
.mgr-ops { display: flex; gap: 2px; flex-shrink: 0; }
.mgr-op {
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
  transition: all var(--duration-fast) var(--ease-out);
}
.mgr-op:hover:not(:disabled) { background: var(--bg-hover); color: var(--text); }
.mgr-danger:hover:not(:disabled) { background: #fdecec; color: var(--danger); }
.mgr-empty { padding: 16px; text-align: center; font-size: 12px; color: var(--text-tertiary); }
.mgr-add { display: flex; gap: 8px; flex-shrink: 0; }
</style>
