<template>
  <div
    class="code-page"
    @dragenter.prevent="onDragEnter"
    @dragover.prevent="onDragOver"
    @dragleave="onDragLeave"
    @drop.prevent="onDrop"
  >
    <!-- 顶部：右上角只有刷新按钮 -->
    <div class="code-topbar">
      <button type="button" class="code-refresh" :class="{ spinning: loading }" title="刷新" :disabled="loading" @click="refresh">
        <el-icon><Refresh /></el-icon>
      </button>
    </div>

    <!-- 缺省页：与其它页面缺省状态一致（图标 + 标题 + 描述 + 主按钮） -->
    <div v-if="!loading && !repos.length" class="code-empty">
      <div class="code-empty-icon">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
          <path d="M8 6L2 12l6 6" />
          <path d="M16 6l6 6-6 6" />
          <path d="M14 4l-4 16" />
        </svg>
      </div>
      <div class="code-empty-title">还没有代码目录</div>
      <div class="code-empty-desc">把文件夹拖进来，或点击下方按钮登记</div>
      <button type="button" class="code-empty-btn" @click="pickAndRegister">登记第一个代码目录</button>
    </div>

    <!-- 卡片区 + 详情列 -->
    <div v-else class="code-main">
      <div class="code-cards">
        <CodeRepoCard
          v-for="r in repos"
          :key="r.id"
          :repo="r"
          :active="r.id === activeId"
          @select="selectRepo(r)"
          @contextmenu="openMenu($event, r)"
        />
        <div v-if="loading && !repos.length" class="code-loading">加载中…</div>
      </div>
      <CodeRepoDetail
        v-if="activeRepo"
        :repo="activeRepo"
        :refresh-key="detailKey"
        @close="activeId = ''"
      />
    </div>

    <!-- 拖拽遮罩 -->
    <div v-if="dragging" class="code-drop-mask">
      <div class="code-drop-box">松开鼠标登记文件夹</div>
    </div>

    <!-- 右键菜单 -->
    <teleport to="body">
      <div v-if="menu.show" class="code-cxt" :style="{ left: menu.x + 'px', top: menu.y + 'px' }" @click.stop>
        <div class="code-cxt-item" @click="menuAction('open')">打开文件夹</div>
        <div class="code-cxt-item" @click="menuAction('refresh')">刷新</div>
        <div class="code-cxt-item" @click="menuAction('edit')">编辑</div>
        <div class="code-cxt-item code-cxt-danger" @click="menuAction('delete')">删除</div>
      </div>
    </teleport>

    <CodeRegisterDialog v-model="registerShow" :paths="registerPaths" :existing-paths="existingPaths" @done="load" />
    <CodeRepoEditDialog v-model="editShow" :repo="editRepo" @saved="load" />
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount, nextTick } from "vue";
import { Refresh } from "@element-plus/icons-vue";
import { toast } from "../../toast.js";
import { confirmDialog } from "../../utils/confirm.js";
import { listCodeRepos, deleteCodeRepo, openCodeFolder } from "../../api/modules/code.js";
import CodeRepoCard from "./components/code/CodeRepoCard.vue";
import CodeRepoDetail from "./components/code/CodeRepoDetail.vue";
import CodeRegisterDialog from "./components/code/CodeRegisterDialog.vue";
import CodeRepoEditDialog from "./components/code/CodeRepoEditDialog.vue";

const props = defineProps({
  // 从客户详情「代码仓库」页签跳转过来时携带：定位并选中该仓库
  focusId: { type: String, default: "" },
});

const repos = ref([]);
const loading = ref(false);
const activeId = ref("");
const detailKey = ref(0);

const activeRepo = computed(() => repos.value.find((r) => r.id === activeId.value) || null);
const existingPaths = computed(() => repos.value.map((r) => r.path));

async function load() {
  loading.value = true;
  try {
    const res = await listCodeRepos({ silent: true });
    if (res?.ok) repos.value = res.data || [];
    else toast(res?.error || "加载代码仓库失败", "error");
    // 选中的仓库被删了 → 关掉详情列
    if (activeId.value && !repos.value.some((r) => r.id === activeId.value)) activeId.value = "";
  } finally {
    loading.value = false;
  }
}

/** 右上角刷新：重拉列表 + 详情列（命令、git）同步刷新 */
async function refresh() {
  await load();
  detailKey.value += 1;
}

function selectRepo(r) {
  activeId.value = r.id;
}

// ===== 缺省页按钮：选目录 → 登记弹窗 =====
async function pickAndRegister() {
  if (!window.neoDesktop?.pickDirectory) {
    toast("当前环境不支持系统目录选择，请把文件夹拖到页面上登记", "error");
    return;
  }
  try {
    const dir = await window.neoDesktop.pickDirectory();
    if (!dir) return;
    openRegister([dir]);
  } catch (e) {
    toast(e?.message || "选择目录失败", "error");
  }
}

// ===== 拖拽登记 =====
const dragging = ref(false);
const registerShow = ref(false);
const registerPaths = ref([]);

function hasFileDrag(e) {
  const types = e.dataTransfer?.types;
  return !!types && Array.from(types).includes("Files");
}
function onDragEnter(e) {
  if (hasFileDrag(e)) dragging.value = true;
}
function onDragOver(e) {
  if (hasFileDrag(e) && e.dataTransfer) e.dataTransfer.dropEffect = "copy";
}
function onDragLeave(e) {
  if (!e.relatedTarget || !e.currentTarget.contains(e.relatedTarget)) dragging.value = false;
}
function collectDropped(e) {
  const dt = e.dataTransfer;
  const paths = [];
  let fileCount = 0;
  const items = dt?.items ? Array.from(dt.items) : [];
  for (const it of items) {
    if (it.kind !== "file") continue;
    let entry = null;
    try { entry = it.webkitGetAsEntry ? it.webkitGetAsEntry() : null; } catch { entry = null; }
    if (entry && !entry.isDirectory) { fileCount += 1; continue; }
    const f = it.getAsFile ? it.getAsFile() : null;
    if (!f) continue;
    const p = window.neoDesktop?.getPathForFile ? window.neoDesktop.getPathForFile(f) : "";
    if (p) paths.push(p);
    else fileCount += 1;
  }
  if (!items.length && dt?.files?.length) {
    for (const f of Array.from(dt.files)) {
      const p = window.neoDesktop?.getPathForFile ? window.neoDesktop.getPathForFile(f) : "";
      if (p) paths.push(p);
    }
  }
  return { paths: [...new Set(paths)], fileCount };
}
function onDrop(e) {
  dragging.value = false;
  const { paths, fileCount } = collectDropped(e);
  if (paths.length) {
    openRegister(paths);
    return;
  }
  if (fileCount) toast("只支持拖入文件夹", "error");
}

function openRegister(paths) {
  registerPaths.value = paths.filter(Boolean);
  if (!registerPaths.value.length) return;
  registerShow.value = true;
}

// ===== 右键菜单 =====
const menu = reactive({ show: false, x: 0, y: 0, repo: null });
const editShow = ref(false);
const editRepo = ref(null);

function openMenu(e, repo) {
  menu.x = e.clientX;
  menu.y = e.clientY;
  menu.repo = repo;
  menu.show = true;
}
function closeMenu() {
  menu.show = false;
}

async function menuAction(action) {
  const repo = menu.repo;
  menu.show = false;
  if (!repo) return;
  if (action === "open") {
    const res = await openCodeFolder(repo.path);
    if (!res?.ok) toast(res?.error || "打开文件夹失败", "error");
  } else if (action === "refresh") {
    await load();
    if (activeId.value === repo.id) detailKey.value += 1;
  } else if (action === "edit") {
    editRepo.value = repo;
    editShow.value = true;
  } else if (action === "delete") {
    const ok = await confirmDialog({
      message: `确认删除登记「${repo.alias}」？只移除登记（连同它的命令），不会删除磁盘上的文件夹。`,
      confirmText: "删除",
    });
    if (!ok) return;
    const res = await deleteCodeRepo(repo.id, { silent: true });
    if (res?.ok) {
      toast("已删除");
      if (activeId.value === repo.id) activeId.value = "";
      await load();
    } else {
      toast(res?.error || "删除失败", "error");
    }
  }
}

// ===== 外部跳转定位 =====
watch(
  () => props.focusId,
  async (id) => {
    if (!id) return;
    await load();
    if (!repos.value.some((r) => r.id === id)) return;
    activeId.value = id;
    await nextTick();
    document.querySelector(".code-cards .crc.active")?.scrollIntoView({ block: "nearest" });
  },
  { immediate: true }
);

onMounted(() => {
  document.addEventListener("click", closeMenu);
  if (!props.focusId) load();
});
onBeforeUnmount(() => {
  document.removeEventListener("click", closeMenu);
});
</script>

<style scoped>
.code-page {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 14px 28px 22px;
  overflow: hidden;
  box-sizing: border-box;
}
.code-topbar {
  flex: none;
  display: flex;
  justify-content: flex-end;
  margin-bottom: 10px;
}
.code-refresh {
  width: 30px;
  height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--border-light);
  border-radius: 6px;
  background: var(--bg-card);
  color: var(--text-secondary);
  cursor: pointer;
  font-size: 15px;
  transition: all var(--duration-fast, 0.14s) ease;
}
.code-refresh:hover:not(:disabled) {
  background: var(--bg-hover);
  color: var(--text);
}
.code-refresh:disabled {
  opacity: 0.5;
  cursor: default;
}
.code-refresh.spinning :deep(svg) {
  animation: code-spin 0.9s linear infinite;
}
@keyframes code-spin {
  to { transform: rotate(360deg); }
}

/* 缺省页 */
.code-empty {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
}
.code-empty-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 88px;
  height: 88px;
  border-radius: 50%;
  background: var(--bg-hover);
  color: var(--text-tertiary);
  margin-bottom: 4px;
}
.code-empty-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
}
.code-empty-desc {
  font-size: 12.5px;
  color: var(--text-tertiary);
}
.code-empty-btn {
  margin-top: 6px;
  height: 34px;
  padding: 0 18px;
  border: none;
  border-radius: 8px;
  background: var(--accent);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  transition: filter var(--duration-fast, 0.14s) ease;
}
.code-empty-btn:hover {
  filter: brightness(1.08);
}

/* 卡片区 + 详情列 */
.code-main {
  flex: 1;
  min-height: 0;
  display: flex;
  gap: 14px;
}
.code-cards {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 12px;
  align-content: start;
  padding-bottom: 8px;
}
.code-loading {
  grid-column: 1 / -1;
  padding: 40px 0;
  text-align: center;
  font-size: 12.5px;
  color: var(--text-tertiary);
}

/* 拖拽遮罩 */
.code-drop-mask {
  position: fixed;
  inset: 0;
  z-index: 3800;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.25);
  pointer-events: none;
}
.code-drop-box {
  padding: 30px 48px;
  border: 2px dashed #fff;
  border-radius: 14px;
  background: rgba(0, 0, 0, 0.25);
  color: #fff;
  font-size: 16px;
  font-weight: 600;
}

/* 右键菜单（teleport 到 body，非 scoped 的类在下方全局样式补） */
</style>

<style>
.code-cxt {
  position: fixed;
  z-index: 4200;
  min-width: 130px;
  padding: 4px;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: 8px;
  box-shadow: var(--shadow-md);
}
.code-cxt-item {
  padding: 7px 12px;
  border-radius: 5px;
  font-size: 12.5px;
  color: var(--text-secondary);
  cursor: pointer;
  transition: background var(--duration-fast, 0.14s) ease, color var(--duration-fast, 0.14s) ease;
}
.code-cxt-item:hover {
  background: var(--bg-hover);
  color: var(--text);
}
.code-cxt-danger:hover {
  color: #d33;
}
</style>
