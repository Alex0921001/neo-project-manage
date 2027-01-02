<template>
  <div class="stp-page">
    <!-- 左侧页签菜单：界面 / 数据 / 版本信息 -->
    <nav class="stp-nav">
      <button
        v-for="t in TABS"
        :key="t.key"
        type="button"
        class="stp-nav-item"
        :class="{ active: tab === t.key }"
        @click="selectTab(t.key)"
      >
        <el-icon class="stp-nav-icon"><component :is="t.icon" /></el-icon>
        <span class="stp-nav-label">{{ t.label }}</span>
      </button>
    </nav>

    <!-- 右侧内容区 -->
    <div class="stp-content">
      <!-- 界面：状态分组配置 + Tab 设置（均全局生效） -->
      <template v-if="tab === 'ui'">
        <section class="stp-card">
          <h3 class="stp-card-title">状态分组配置</h3>
          <StatusGroupConfigPanel />
        </section>

        <section class="stp-card">
          <h3 class="stp-card-title">Tab 设置</h3>
          <TabConfigPanel />
        </section>
      </template>

      <!-- 数据：数据目录 + 数据导入导出 -->
      <template v-else-if="tab === 'data'">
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

        <section class="stp-card">
          <h3 class="stp-card-title">数据导入导出</h3>
          <div class="stp-hint">把数据导出为 zip 压缩包，或从导出包导入。导入按名称判重：同名已存在的数据会跳过，不覆盖。项目导入时自动包含任务、需求、方案、验证、备注、文件记录、审计、批注、评论、版本等。</div>
          <div class="stp-io-actions">
            <button type="button" class="stp-btn stp-btn-primary" @click="exportShow = true">导出数据</button>
            <button type="button" class="stp-btn" :disabled="importing" @click="triggerImport">{{ importing ? "导入中..." : "导入数据" }}</button>
            <input ref="fileInputRef" type="file" accept=".zip" style="display: none" @change="onPickImportFile" />
          </div>
        </section>
      </template>

      <!-- 版本信息 -->
      <template v-else>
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
      </template>
    </div>

    <!-- 导出选择弹窗 -->
    <FormDialog
      v-model:show="exportShow"
      title="导出数据"
      :width="500"
      :height="430"
      :saving="exporting"
      save-text="导出 zip"
      @save="doExport"
    >
      <div class="stp-export-tip">选择要导出的内容（打包为一个 zip，下载到系统「下载」目录）：</div>
      <el-checkbox-group v-model="exportParts" class="stp-export-parts">
        <el-checkbox value="quick">临时任务</el-checkbox>
        <el-checkbox value="projects">项目列表（自动包含任务、需求、方案、验证、备注、文件、审计等）</el-checkbox>
        <el-checkbox value="customers">客户信息（客户 + 登记文件记录 + 备注）</el-checkbox>
        <el-checkbox value="kb">知识库（根目录下的文件内容）</el-checkbox>
        <el-checkbox value="dict">字典内容（分类 + 明细）</el-checkbox>
      </el-checkbox-group>
    </FormDialog>

    <!-- 压缩包含知识库内容但未设根目录时的弹窗 -->
    <FloatPanel v-model="kbDlgShow" title="压缩包包含知识库内容" :default-width="480" :default-height="280" :min-width="400" :min-height="240">
      <div class="stp-dlg-body">
        <p class="stp-dlg-text">压缩包中包含 {{ kbPendingCount }} 个知识库文件，但当前还没有设置知识库根目录。</p>
        <p class="stp-hint">设置根目录后，知识库内容会写入该目录；也可以放弃导入知识库内容，只导入其余数据。</p>
        <div class="stp-dlg-actions">
          <button type="button" class="stp-btn" :disabled="importing" @click="skipKbAndImport">放弃导入知识库内容</button>
          <button type="button" class="stp-btn stp-btn-primary" :disabled="importing" @click="setKbRootAndImport">设置知识库根目录并导入</button>
        </div>
      </div>
    </FloatPanel>

    <!-- 导入结果弹窗 -->
    <FloatPanel v-model="resultShow" title="导入结果" :default-width="420" :default-height="380" :min-width="360" :min-height="280">
      <div class="stp-dlg-body">
        <div class="stp-result-list">
          <div v-for="row in resultRows" :key="row.label" class="stp-result-row">
            <span class="stp-result-key">{{ row.label }}</span>
            <span class="stp-result-val">{{ row.value }}</span>
          </div>
        </div>
        <div class="stp-dlg-actions">
          <button type="button" class="stp-btn stp-btn-primary" @click="resultShow = false">知道了</button>
        </div>
      </div>
    </FloatPanel>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from "vue";
import { Monitor, Coin, InfoFilled } from "@element-plus/icons-vue";
import { toast } from "../../toast.js";
import { confirmDialog } from "../../utils/confirm.js";
import { getDesktopInfo, inspectDataDir, switchDataDir } from "../../api/modules/desktop.js";
import { getVersion } from "../../api.js";
import { isDesktop } from "../../api/runtime.js";
import FormDialog from "../../components/FormDialog.vue";
import FloatPanel from "../../components/FloatPanel.vue";
import { exportData, importData } from "../../api/modules/transfer.js";
import { pickFolder, setKbConfig } from "../../api/modules/knowledge.js";
import StatusGroupConfigPanel from "./components/StatusGroupConfigPanel.vue";
import TabConfigPanel from "./components/TabConfigPanel.vue";

const emit = defineEmits(["changed"]);

// ===== 设置页签：界面 / 数据 / 版本信息 =====
const TABS = [
  { key: "ui", label: "界面", icon: Monitor },
  { key: "data", label: "数据", icon: Coin },
  { key: "version", label: "版本信息", icon: InfoFilled },
];
const SETTINGS_TAB_KEY = "neo-pm-settings-tab";

function readTab() {
  try {
    const saved = localStorage.getItem(SETTINGS_TAB_KEY);
    if (TABS.some((t) => t.key === saved)) return saved;
  } catch { /* ignore */ }
  return "ui";
}
const tab = ref(readTab());

function selectTab(key) {
  tab.value = key;
  try { localStorage.setItem(SETTINGS_TAB_KEY, key); } catch { /* ignore */ }
}

// 桌面端专属：数据目录设置；其他宿主下「数据」只展示导入导出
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

// ===== 数据导入导出 =====
const exportShow = ref(false);
const exportParts = ref(["quick", "projects", "customers", "kb", "dict"]);
const exporting = ref(false);
const fileInputRef = ref(null);
const importing = ref(false);
const pendingImport = ref(null); // { filename, base64 }
const kbDlgShow = ref(false);
const kbPendingCount = ref(0);
const resultShow = ref(false);
const resultRows = ref([]);

function downloadZip(filename, base64) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  const blob = new Blob([bytes], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename || "neo-pm-export.zip";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("文件读取失败"));
    reader.onload = () => {
      const s = String(reader.result || "");
      const i = s.indexOf(",");
      resolve(i >= 0 ? s.slice(i + 1) : s);
    };
    reader.readAsDataURL(file);
  });
}

async function doExport() {
  if (exporting.value) return;
  if (!exportParts.value.length) {
    toast("请至少选择一项导出内容", "error");
    return;
  }
  exporting.value = true;
  try {
    const res = await exportData(exportParts.value);
    if (!res?.ok) {
      toast(res?.error || "导出失败", "error");
      return;
    }
    downloadZip(res.data.filename, res.data.base64);
    exportShow.value = false;
    toast("已导出，文件在系统「下载」目录");
  } finally {
    exporting.value = false;
  }
}

function triggerImport() {
  if (importing.value) return;
  fileInputRef.value?.click();
}

async function onPickImportFile(e) {
  const file = e.target?.files?.[0];
  if (e.target) e.target.value = "";
  if (!file) return;
  if (!/\.zip$/i.test(file.name)) {
    toast("请选择 zip 压缩包", "error");
    return;
  }
  try {
    pendingImport.value = { filename: file.name, base64: await fileToBase64(file) };
  } catch {
    toast("读取文件失败", "error");
    return;
  }
  await runImport("auto");
}

async function runImport(kbMode) {
  if (!pendingImport.value) return;
  importing.value = true;
  try {
    const res = await importData({ ...pendingImport.value, kb: kbMode });
    if (!res?.ok) {
      toast(res?.error || "导入失败", "error");
      return;
    }
    const data = res.data;
    if (data.needKbRoot) {
      kbPendingCount.value = data.kbFileCount || 0;
      kbDlgShow.value = true;
      return;
    }
    kbDlgShow.value = false;
    pendingImport.value = null;
    showImportResult(data);
    emit("changed");
  } finally {
    importing.value = false;
  }
}

async function setKbRootAndImport() {
  const picked = await pickFolder();
  if (!picked?.ok) {
    if (picked?.error && picked.error !== "未选择文件夹") toast(picked.error, "error");
    return;
  }
  const dir = (picked.paths || [])[0];
  if (!dir) return;
  const saved = await setKbConfig(dir, { silent: true });
  if (!saved?.ok) {
    toast(saved?.error || "设置知识库根目录失败", "error");
    return;
  }
  await runImport("use");
}

async function skipKbAndImport() {
  await runImport("skip");
}

function showImportResult(data) {
  const rows = [];
  const add = (label, o) => {
    if (!o) return;
    rows.push({ label, value: `新增 ${o.created}，跳过 ${o.skipped}` });
  };
  add("字典分类", data.dictCategories);
  add("字典明细", data.dictItems);
  add("客户", data.customers);
  add("项目", data.projects);
  add("临时任务", data.quickTasks);
  if (data.projects?.created) rows.push({ label: "项目任务", value: `新增 ${data.tasks || 0}` });
  if (data.kbFiles) rows.push({ label: "知识库文件", value: `写入 ${data.kbFiles} 个` });
  else if (data.parts?.kb) rows.push({ label: "知识库文件", value: "未导入" });
  resultRows.value = rows;
  resultShow.value = true;
}
</script>

<style scoped>
.stp-page {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: stretch;
  gap: 16px;
  padding: 18px 28px 0 16px;
  box-sizing: border-box;
  overflow: hidden;
}

/* 左侧页签菜单 */
.stp-nav {
  flex: 0 0 auto;
  width: 136px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-top: 2px;
}
.stp-nav-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 36px;
  padding: 0 10px;
  border: none;
  border-radius: var(--radius-md, 8px);
  background: transparent;
  color: var(--text-secondary);
  font-size: 12.5px;
  font-weight: 500;
  font-family: inherit;
  cursor: pointer;
  text-align: left;
  white-space: nowrap;
  box-sizing: border-box;
  transition: background var(--duration-fast, 0.14s) var(--ease-out, ease), color var(--duration-fast, 0.14s) var(--ease-out, ease);
}
.stp-nav-item:hover {
  background: var(--bg-hover);
  color: var(--text);
}
.stp-nav-item.active {
  background: var(--bg-hover);
  color: var(--text);
  font-weight: 700;
}
.stp-nav-icon {
  flex: 0 0 auto;
  font-size: 16px;
}
.stp-nav-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 右侧内容区 */
.stp-content {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-bottom: 28px;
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
.stp-io-actions {
  display: flex;
  gap: 8px;
}
.stp-export-tip {
  font-size: 12.5px;
  color: var(--text-secondary);
  margin-bottom: 10px;
}
.stp-export-parts {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-start;
}
.stp-dlg-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 18px;
  font-size: 13px;
  color: var(--text);
  height: 100%;
  box-sizing: border-box;
}
.stp-dlg-text {
  margin: 0;
  line-height: 1.6;
}
.stp-dlg-actions {
  margin-top: auto;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.stp-result-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.stp-result-row {
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding: 6px 0;
  border-bottom: 1px solid var(--border-light);
  font-size: 12.5px;
}
.stp-result-row:last-child { border-bottom: none; }
.stp-result-key { width: 110px; flex: none; color: var(--text-tertiary); }
.stp-result-val { color: var(--text); }
</style>
