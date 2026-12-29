<template>
  <FloatPanel
    :model-value="show"
    @update:model-value="onShowChange"
    title="桌面设置"
    :default-width="640"
    :default-height="460"
    :min-width="520"
    :min-height="380"
  >
    <div class="ds-body">
      <div class="ds-section">
        <div class="ds-label">当前数据目录</div>
        <div class="ds-path">{{ info?.dataDir || "加载中..." }}</div>
        <div v-if="info?.configFile" class="ds-hint">配置文件：{{ info.configFile }}</div>
      </div>

      <div class="ds-section">
        <div class="ds-label">修改数据目录</div>
        <div class="ds-row">
          <input
            v-model="target"
            class="ds-input"
            type="text"
            placeholder="输入绝对路径，或点击右侧选择目录"
            @keydown.enter="inspect"
          />
          <button type="button" class="ds-btn" :disabled="busy" @click="pickDir">选择目录</button>
          <button type="button" class="ds-btn" :disabled="busy || !target.trim()" @click="inspect">检测</button>
        </div>
        <div v-if="inspectError" class="ds-status ds-status-error">{{ inspectError }}</div>
        <div v-else-if="inspected" class="ds-status" :class="statusClass">{{ statusText }}</div>
        <div class="ds-hint">
          切换时默认把当前数据复制到新目录，原目录保留不动；目标目录已有项目数据时仅切换指向，不覆盖目标数据。
        </div>
      </div>

      <div class="ds-footer">
        <button type="button" class="ds-btn" @click="close">关闭</button>
        <button
          type="button"
          class="ds-btn ds-btn-primary"
          :disabled="!canSwitch || busy"
          @click="confirmSwitch"
        >{{ busy ? "处理中..." : actionLabel }}</button>
      </div>
    </div>
  </FloatPanel>
</template>

<script setup>
import { ref, computed, watch } from "vue";
import FloatPanel from "../../../components/FloatPanel.vue";
import { toast } from "../../../toast.js";
import { confirmDialog } from "../../../utils/confirm.js";
import { getDesktopInfo, inspectDataDir, switchDataDir } from "../../../api/modules/desktop.js";

const props = defineProps({ show: Boolean });
const emit = defineEmits(["update:show"]);

const info = ref(null);
const target = ref("");
const inspected = ref(null);
const inspectError = ref("");
const busy = ref(false);
let inspectSeq = 0;

function onShowChange(v) {
  emit("update:show", v);
}

function close() {
  emit("update:show", false);
}

async function loadInfo() {
  const res = await getDesktopInfo();
  if (res?.ok) info.value = res.data;
  else inspectError.value = res?.error || "获取桌面配置失败";
}

function resetState() {
  target.value = "";
  inspected.value = null;
  inspectError.value = "";
  busy.value = false;
}

watch(
  () => props.show,
  async (v) => {
    if (!v) return;
    resetState();
    info.value = null;
    await loadInfo();
  },
);

async function inspect() {
  const p = target.value.trim();
  inspectError.value = "";
  inspected.value = null;
  if (!p) return;
  const seq = ++inspectSeq;
  const res = await inspectDataDir(p);
  if (seq !== inspectSeq) return;
  if (!res?.ok) {
    inspectError.value = res?.error || "目录检测失败";
    return;
  }
  inspected.value = res.data;
}

async function pickDir() {
  if (!window.neoDesktop?.pickDirectory) {
    toast("当前环境不支持系统目录选择，请手动输入路径", "error");
    return;
  }
  try {
    const selected = await window.neoDesktop.pickDirectory();
    if (!selected) return;
    target.value = selected;
    await inspect();
  } catch (e) {
    toast(e?.message || "选择目录失败", "error");
  }
}

const sameAsCurrent = computed(() => {
  if (!info.value?.dataDir || !target.value.trim()) return false;
  const norm = (s) => String(s).replace(/[\\/]+$/, "").toLowerCase();
  return norm(info.value.dataDir) === norm(target.value.trim());
});

const actionMode = computed(() => {
  if (!inspected.value) return "";
  if (sameAsCurrent.value) return "";
  if (inspected.value.hasData) return "use-existing";
  if (!inspected.value.exists || inspected.value.isEmpty) return "copy";
  return "";
});

const canSwitch = computed(() => !!actionMode.value);

const actionLabel = computed(() => {
  if (sameAsCurrent.value) return "当前正在使用的目录";
  if (actionMode.value === "use-existing") return "使用该目录已有数据并切换";
  if (actionMode.value === "copy") return "复制当前数据并切换到此目录";
  return "请先检测目录";
});

function formatBytes(n) {
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

const statusText = computed(() => {
  const d = inspected.value;
  if (!d) return "";
  if (sameAsCurrent.value) return "这是当前正在使用的数据目录";
  if (d.hasData) return `检测到已有项目数据（${d.fileCount} 个文件，${formatBytes(d.sizeBytes)}），可切换使用`;
  if (!d.exists) return "目录不存在，切换时会自动创建并复制当前数据";
  if (d.isEmpty) return "空目录，可复制当前数据后切换";
  return `目录非空且未检测到 projects.sqlite（${d.fileCount} 个文件），请选择空目录或已有项目数据目录`;
});

const statusClass = computed(() => {
  const d = inspected.value;
  if (!d) return "";
  if (sameAsCurrent.value) return "ds-status-warn";
  if (d.hasData) return "ds-status-ok";
  if (!d.exists || d.isEmpty) return "ds-status-ok";
  return "ds-status-error";
});

async function confirmSwitch() {
  if (!actionMode.value || busy.value) return;
  const p = target.value.trim();
  const mode = actionMode.value;
  const message = mode === "copy"
    ? `将把当前数据复制到：\n${p}\n然后切换到新目录。原目录保留不动，确定继续？`
    : `将切换到目标目录已有数据：\n${p}\n当前目录数据不会被修改，确定继续？`;
  const ok = await confirmDialog({ title: "切换数据目录", message, confirmText: "确认切换" });
  if (!ok) return;
  busy.value = true;
  const res = await switchDataDir(p, mode);
  busy.value = false;
  if (!res?.ok) {
    toast(res?.error || "数据目录切换失败", "error");
    return;
  }
  toast("数据目录已切换，即将刷新");
  setTimeout(() => {
    try { window.location.reload(); } catch { /* ignore */ }
  }, 600);
}
</script>

<style scoped>
.ds-body {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 18px 20px;
  height: 100%;
  box-sizing: border-box;
  font-size: 13px;
  color: var(--text);
}
.ds-section { display: flex; flex-direction: column; gap: 8px; }
.ds-label { font-size: 12px; font-weight: 700; color: var(--text-secondary); }
.ds-path {
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg-subtle, var(--bg-hover));
  font-family: Consolas, "Courier New", monospace;
  font-size: 12px;
  word-break: break-all;
  color: var(--text);
}
.ds-row { display: flex; gap: 8px; }
.ds-input {
  flex: 1;
  min-width: 0;
  padding: 7px 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg-card);
  color: var(--text);
  font-size: 12.5px;
  outline: none;
}
.ds-input:focus { border-color: var(--accent); }
.ds-btn {
  flex: none;
  padding: 6px 14px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: transparent;
  color: var(--text);
  font-size: 12.5px;
  cursor: pointer;
}
.ds-btn:hover:not(:disabled) { border-color: var(--text); }
.ds-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.ds-btn-primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.ds-btn-primary:hover:not(:disabled) { filter: brightness(1.06); }
.ds-status {
  padding: 7px 10px;
  border-radius: 6px;
  font-size: 12px;
  line-height: 1.5;
  background: var(--bg-hover);
}
.ds-status-ok { color: var(--status-done-text, var(--accent)); background: var(--accent-subtle, var(--bg-hover)); }
.ds-status-warn { color: var(--status-delay-text, var(--text-secondary)); background: var(--bg-hover); }
.ds-status-error { color: var(--status-delay-text, #b45309); background: var(--bg-hover); }
.ds-hint { font-size: 11.5px; line-height: 1.6; color: var(--text-tertiary); word-break: break-all; }
.ds-footer {
  margin-top: auto;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
