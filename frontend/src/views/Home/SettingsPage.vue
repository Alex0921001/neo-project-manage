<template>
  <div class="stp-page">
    <!-- 左栏（70%）：功能卡片，后续新功能依次往下加 -->
    <div class="stp-main">
      <!-- 数据目录（仅桌面端提供管理接口） -->
      <section v-if="isDesktopMode" class="stp-card">
        <h3 class="stp-card-title">数据目录</h3>

        <div class="stp-field">
          <div class="stp-label">当前数据目录</div>
          <div class="stp-path">{{ info?.dataDir || "加载中..." }}</div>
          <div v-if="info?.configFile" class="stp-hint">配置文件：{{ info.configFile }}</div>
        </div>

        <div class="stp-field">
          <div class="stp-label">修改数据目录</div>
          <div class="stp-row">
            <input
              v-model="target"
              class="stp-input"
              type="text"
              placeholder="输入绝对路径，或点击右侧选择目录"
              @keydown.enter="inspect"
            />
            <button type="button" class="stp-btn" :disabled="busy" @click="pickDir">选择目录</button>
            <button type="button" class="stp-btn" :disabled="busy || !target.trim()" @click="inspect">检测</button>
          </div>
          <div v-if="inspectError" class="stp-status stp-status-error">{{ inspectError }}</div>
          <div v-else-if="inspected" class="stp-status" :class="statusClass">{{ statusText }}</div>
          <div class="stp-hint">
            切换时默认把当前数据复制到新目录，原目录保留不动；目标目录已有项目数据时仅切换指向，不覆盖目标数据。
          </div>
          <div class="stp-actions">
            <button
              type="button"
              class="stp-btn stp-btn-primary"
              :disabled="!canSwitch || busy"
              @click="confirmSwitch"
            >{{ busy ? "处理中..." : actionLabel }}</button>
          </div>
        </div>
      </section>
    </div>

    <!-- 右栏（30%）：版本信息 -->
    <aside class="stp-side">
      <section class="stp-card">
        <h3 class="stp-card-title">版本信息</h3>
        <div class="stp-info">
          <div class="stp-info-row">
            <span class="stp-info-key">版本号</span>
            <span class="stp-info-val stp-ver">v{{ versionInfo?.version || "—" }}</span>
          </div>
          <div class="stp-info-row">
            <span class="stp-info-key">版本来源</span>
            <span class="stp-info-val">{{ versionInfo?.source || "—" }}{{ versionInfo?.fallback ? "（静态兜底）" : "" }}</span>
          </div>
          <div class="stp-info-row">
            <span class="stp-info-key">前端构建时间</span>
            <span class="stp-info-val">{{ fmtDateTime(versionInfo?.frontendBuiltAt) }}</span>
          </div>
          <div class="stp-info-row">
            <span class="stp-info-key">后端加载时间</span>
            <span class="stp-info-val">{{ fmtDateTime(versionInfo?.loadedAt) }}</span>
          </div>
        </div>
      </section>
    </aside>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from "vue";
import { toast } from "../../toast.js";
import { confirmDialog } from "../../utils/confirm.js";
import { getDesktopInfo, inspectDataDir, switchDataDir } from "../../api/modules/desktop.js";
import { getVersion } from "../../api.js";
import { isDesktop } from "../../api/runtime.js";

// 桌面端专属：数据目录设置；其他宿主下只展示版本信息
const isDesktopMode = isDesktop();

const info = ref(null);
const target = ref("");
const inspected = ref(null);
const inspectError = ref("");
const busy = ref(false);
let inspectSeq = 0;

const versionInfo = ref(null);

async function loadInfo() {
  const res = await getDesktopInfo();
  if (res?.ok) info.value = res.data;
  else inspectError.value = res?.error || "获取桌面配置失败";
}

async function loadVersion() {
  try {
    const v = await getVersion();
    if (v) versionInfo.value = v;
  } catch { /* 忽略：版本号拿不到不影响页面 */ }
}

function fmtDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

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
  if (sameAsCurrent.value) return "stp-status-warn";
  if (d.hasData) return "stp-status-ok";
  if (!d.exists || d.isEmpty) return "stp-status-ok";
  return "stp-status-error";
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

onMounted(() => {
  if (isDesktopMode) loadInfo();
  loadVersion();
});
</script>

<style scoped>
.stp-page {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 18px 28px 28px;
  display: flex;
  align-items: flex-start;
  gap: 16px;
  box-sizing: border-box;
}
/* 左栏 70%：功能卡片列 */
.stp-main {
  flex: 1 1 70%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
/* 右栏 30%：版本信息 */
.stp-side {
  flex: 0 0 30%;
  min-width: 220px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.stp-card {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px 18px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  background: var(--bg-card);
}
.stp-card-title {
  margin: 0;
  font-size: 13.5px;
  font-weight: 700;
  color: var(--text);
}
.stp-field { display: flex; flex-direction: column; gap: 8px; }
.stp-label { font-size: 12px; font-weight: 700; color: var(--text-secondary); }
.stp-path {
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg-subtle, var(--bg-hover));
  font-family: Consolas, "Courier New", monospace;
  font-size: 12px;
  word-break: break-all;
  color: var(--text);
}
.stp-row { display: flex; gap: 8px; }
.stp-input {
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
.stp-input:focus { border-color: var(--accent); }
.stp-btn {
  flex: none;
  padding: 6px 14px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: transparent;
  color: var(--text);
  font-size: 12.5px;
  font-family: inherit;
  cursor: pointer;
}
.stp-btn:hover:not(:disabled) { border-color: var(--text); }
.stp-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.stp-btn-primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.stp-btn-primary:hover:not(:disabled) { filter: brightness(1.06); }
.stp-status {
  padding: 7px 10px;
  border-radius: 6px;
  font-size: 12px;
  line-height: 1.5;
  background: var(--bg-hover);
}
.stp-status-ok { color: var(--status-done-text, var(--accent)); background: var(--accent-subtle, var(--bg-hover)); }
.stp-status-warn { color: var(--status-delay-text, var(--text-secondary)); background: var(--bg-hover); }
.stp-status-error { color: var(--status-delay-text, #b45309); background: var(--bg-hover); }
.stp-hint { font-size: 11.5px; line-height: 1.6; color: var(--text-tertiary); word-break: break-all; }
.stp-actions { display: flex; justify-content: flex-end; }

.stp-info { display: flex; flex-direction: column; }
.stp-info-row {
  display: flex;
  align-items: baseline;
  gap: 16px;
  padding: 8px 0;
  border-bottom: 1px solid var(--border-light);
  font-size: 12.5px;
}
.stp-info-row:last-child { border-bottom: none; padding-bottom: 0; }
.stp-info-key { width: 96px; flex: none; color: var(--text-tertiary); }
.stp-info-val { color: var(--text); word-break: break-all; font-variant-numeric: tabular-nums; }
.stp-ver { color: var(--accent); font-weight: 600; }
</style>
