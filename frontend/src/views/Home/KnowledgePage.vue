<template>
  <div class="kb-page">
    <!-- 首次加载配置 -->
    <div v-if="!configLoaded" class="kb-state">正在加载知识库…</div>

    <!-- 未配置根目录：空态 -->
    <div v-else-if="!rootDir" class="kb-empty">
      <div class="kb-empty-board">
        <div class="kb-empty-icon">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
          </svg>
        </div>
        <h3 class="kb-empty-title">知识库</h3>
        <p class="kb-empty-desc">还没有设置知识库地址。选择一个文件夹作为根目录，知识库会直接读取并展示里面的内容。</p>
        <button class="kb-btn-primary" :disabled="choosing" @click="chooseRoot">
          {{ choosing ? "请在弹窗中选择文件夹…" : "添加知识库地址" }}
        </button>
      </div>
    </div>

    <!-- 已配置：目录浏览 -->
    <template v-else>
      <div class="kb-head">
        <div class="kb-head-left">
          <button class="kb-back-btn" :disabled="!currentDir" title="返回上一级" aria-label="返回上一级" @click="goUp">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
          </button>
          <div class="kb-crumb" :title="rootDir">
            <button class="kb-crumb-seg kb-crumb-root" @click="goDir('')">{{ rootName || rootDir }}</button>
            <template v-for="(seg, i) in crumbs" :key="i">
              <span class="kb-crumb-sep">/</span>
              <button class="kb-crumb-seg" @click="goDir(crumbDir(i))">{{ seg }}</button>
            </template>
          </div>
        </div>
        <div class="kb-head-right">
          <!-- 文件名模糊搜索 + 排序（在「更换目录」左侧） -->
          <div class="kb-search">
            <svg class="kb-search-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7" /><path d="M16.5 16.5L21 21" /></svg>
            <input v-model="keyword" class="kb-search-input" placeholder="搜索文件名..." />
            <button v-if="keyword" class="kb-search-clear" title="清空" @click="keyword = ''">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18" /><line x1="6" y1="18" x2="18" y2="6" /></svg>
            </button>
          </div>
          <select v-model="sortBy" class="kb-sort-select" title="排序方式">
            <option value="name">名称排序</option>
            <option value="time">时间排序</option>
            <option value="type">类型排序</option>
          </select>
          <button class="kb-tool-btn" :disabled="choosing" @click="chooseRoot">{{ choosing ? "选择中…" : "更换目录" }}</button>
          <RefreshButton :loading="listLoading" @click="loadDir(currentDir)" />
        </div>
      </div>

      <div class="kb-body" @contextmenu.prevent="openBlankMenu($event)">
        <div v-if="listLoading" class="kb-state">
          <span class="kb-spinner"></span>
          正在读取目录…
        </div>
        <div v-else-if="listError" class="kb-state kb-error">
          <span>{{ listError }}</span>
          <button class="kb-link-btn" @click="loadDir(currentDir)">重试</button>
        </div>
        <div v-else-if="entries.length === 0" class="kb-empty-dir">{{ keyword.trim() ? "没有匹配的文件或文件夹" : "这个文件夹里还没有可展示的内容" }}</div>
        <template v-else>
          <div v-if="folders.length === 0 && files.length === 0" class="kb-empty-dir">没有匹配的文件或文件夹</div>
          <!-- 文件夹区（独立一行，上方） -->
          <div v-if="folders.length" class="kb-folders">
            <div
              v-for="it in folders"
              :key="it.rel"
              class="kb-folder-item"
              :data-rel="it.rel"
              @click="onCardClick(it)"
              @contextmenu.prevent.stop="openItemMenu(it, $event)"
            >
              <svg class="kb-folder-glyph" viewBox="0 0 24 24" aria-hidden="true">
                <path class="folder-back" d="M2.5 6.8A1.8 1.8 0 0 1 4.3 5h4.6l2 2h8.8A1.8 1.8 0 0 1 21.5 8.8V10h-19V6.8z" />
                <path class="folder-front" d="M2.5 9.8h19l-1.7 8.6a1.8 1.8 0 0 1-1.76 1.4H6a1.8 1.8 0 0 1-1.76-1.4L2.5 9.8z" />
              </svg>
              <span class="kb-folder-name" :title="it.name">{{ it.name }}</span>
            </div>
          </div>

          <!-- 知识点区（独立一行，下方）：白色预览页 + 居中文件名 -->
          <div v-if="files.length" class="kb-files">
            <div
              v-for="it in files"
              :key="it.rel"
              class="kb-knowledge"
              :data-rel="it.rel"
              @click="onCardClick(it)"
              @contextmenu.prevent.stop="openItemMenu(it, $event)"
            >
              <div class="kb-preview-page">
                <!-- 图片：缩略图 -->
                <img v-if="it.kind === 'image'" class="kb-preview-page-img" :src="kbRawUrl(it.rel)" loading="lazy" alt="" />
                <!-- 文本类：首屏内容预览 -->
                <div v-else-if="previews[it.rel]?.html" class="kb-card-preview kb-preview-html" v-html="previews[it.rel].html"></div>
                <div v-else-if="previews[it.rel]?.text" class="kb-card-preview kb-preview-text">{{ previews[it.rel].text }}</div>
                <div v-else-if="previews[it.rel]?.loading" class="kb-preview-skeleton">
                  <span></span><span></span><span></span><span></span>
                </div>
                <div v-else class="kb-file-fallback">
                  <svg class="kb-file-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
                  </svg>
                  <span class="kb-file-ext">{{ typeLabel(it.ext) }}</span>
                </div>
              </div>
              <div class="kb-knowledge-name" :title="it.name">{{ it.name }}</div>
            </div>
          </div>
        </template>
      </div>
    </template>

    <!-- 右键菜单 -->
    <Teleport to="body">
      <div v-if="menu.show" class="kb-menu" :style="menuStyle" @click.stop @contextmenu.prevent>
        <template v-if="menu.item">
          <button v-if="!menu.item.isDir" class="kb-menu-item" @click="menuOpenFile">使用默认程序打开</button>
          <button class="kb-menu-item" @click="menuOpenFolder">打开文件夹</button>
          <button class="kb-menu-item" @click="menuNew">新建知识点</button>
          <div class="kb-menu-sep"></div>
          <button class="kb-menu-item" @click="menuCopyPath">复制路径</button>
        </template>
        <template v-else>
          <button class="kb-menu-item" @click="menuNew">新建知识点</button>
          <button class="kb-menu-item" @click="menuRefresh">刷新</button>
        </template>
      </div>
    </Teleport>

    <KnowledgePreviewPanel v-model="previewShow" :item="previewItem" :root-dir="rootDir" />
    <KnowledgeNewModal v-model="newShow" :dir="newDir" @saved="onCreated" />
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onUnmounted } from "vue";
import {
  getKbConfig,
  setKbConfig,
  listKb,
  previewKb,
  pickFolder,
  kbRawUrl,
  openFolderDirect,
} from "../../api/modules/knowledge.js";
import { openFile as openFileApi, openFolder as openFolderApi } from "../../api/modules/file.js";
import { toast } from "../../toast.js";
import RefreshButton from "../../components/RefreshButton.vue";
import KnowledgePreviewPanel from "./components/KnowledgePreviewPanel.vue";
import KnowledgeNewModal from "./components/KnowledgeNewModal.vue";

// ===== 配置 / 目录状态 =====
const configLoaded = ref(false);
const rootDir = ref("");
const rootName = ref("");
const currentDir = ref("");
const parentDir = ref(null);
const entries = ref([]);
const listLoading = ref(false);
const listError = ref("");
const choosing = ref(false);
// 卡片首屏内容预览缓存：rel -> { loading? , html?, text?, kind, tooLarge? , error? }
const previews = reactive({});

function needsPreview(it) {
  return !it.isDir && it.kind && it.kind !== "image" && it.kind !== "pdf" && it.kind !== "doc";
}

/** 为当前目录里需要缩略的文件拉取首屏内容预览（有缓存不重复拉） */
function loadPreviews(list) {
  for (const it of list || []) {
    if (!needsPreview(it)) continue;
    if (previews[it.rel] !== undefined) continue;
    previews[it.rel] = { loading: true };
    previewKb(it.rel, { silent: true })
      .then((res) => {
        previews[it.rel] = res?.ok ? res.data : { error: true };
      })
      .catch(() => {
        previews[it.rel] = { error: true };
      });
  }
}

const crumbs = computed(() => (currentDir.value ? currentDir.value.split("/") : []));
// 搜索 + 排序
const keyword = ref("");
const sortBy = ref("name");
function byNameCmp(a, b) {
  return a.name.localeCompare(b.name, "zh-CN", { numeric: true, sensitivity: "base" });
}
function byTimeCmp(a, b) {
  const ta = Date.parse(a.mtime || "") || 0;
  const tb = Date.parse(b.mtime || "") || 0;
  return tb - ta || byNameCmp(a, b);
}
function byTypeCmp(a, b) {
  const ea = String(a.ext || "").toLowerCase();
  const eb = String(b.ext || "").toLowerCase();
  return ea.localeCompare(eb) || byNameCmp(a, b);
}
const filteredEntries = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  if (!kw) return entries.value;
  return entries.value.filter((e) => e.name.toLowerCase().includes(kw));
});
const folders = computed(() => {
  const arr = filteredEntries.value.filter((e) => e.isDir);
  arr.sort(sortBy.value === "time" ? byTimeCmp : byNameCmp);
  return arr;
});
const files = computed(() => {
  const arr = filteredEntries.value.filter((e) => !e.isDir);
  if (sortBy.value === "time") arr.sort(byTimeCmp);
  else if (sortBy.value === "type") arr.sort(byTypeCmp);
  else arr.sort(byNameCmp);
  return arr;
});
function crumbDir(i) {
  return crumbs.value.slice(0, i + 1).join("/");
}

async function loadConfig() {
  const res = await getKbConfig({ silent: true });
  configLoaded.value = true;
  if (res?.ok && res.data?.rootDir) {
    rootDir.value = res.data.rootDir;
    rootName.value = res.data.name || "";
    await loadDir("");
  }
}

async function loadDir(dir) {
  listLoading.value = true;
  listError.value = "";
  closeMenu();
  try {
    const res = await listKb(dir || "", { silent: true });
    if (res?.ok) {
      entries.value = res.data.entries || [];
      currentDir.value = res.data.dir || "";
      parentDir.value = res.data.parent;
      if (res.data.rootDir) {
        rootDir.value = res.data.rootDir;
        rootName.value = res.data.name || "";
      }
      loadPreviews(entries.value);
    } else {
      entries.value = [];
      listError.value = res?.error || "读取目录失败";
    }
  } finally {
    listLoading.value = false;
  }
}

function goDir(rel) {
  if (rel === currentDir.value) return;
  loadDir(rel);
}

function goUp() {
  if (parentDir.value === null || parentDir.value === undefined) return;
  loadDir(parentDir.value);
}

async function chooseRoot() {
  if (choosing.value) return;
  choosing.value = true;
  try {
    const picked = await pickFolder();
    if (!picked?.ok) {
      if (picked?.error && picked.error !== "未选择文件夹") toast(picked.error, "error");
      return;
    }
    const dir = (picked.paths || [])[0];
    if (!dir) return;
    const saved = await setKbConfig(dir, { silent: true });
    if (!saved?.ok) {
      toast(saved?.error || "设置知识库地址失败", "error");
      return;
    }
    rootDir.value = saved.data.rootDir;
    rootName.value = saved.data.name || "";
    currentDir.value = "";
    toast("已设置知识库地址");
    await loadDir("");
  } finally {
    choosing.value = false;
  }
}

// ===== 卡片交互 =====
const previewShow = ref(false);
const previewItem = ref(null);

function onCardClick(it) {
  closeMenu();
  if (it.isDir) {
    loadDir(it.rel);
  } else {
    previewItem.value = it;
    previewShow.value = true;
  }
}

function absOf(rel) {
  const root = String(rootDir.value || "").replace(/[\\/]+$/, "");
  const parts = String(rel || "").split("/").filter(Boolean).join("\\");
  return parts ? `${root}\\${parts}` : root;
}

function typeLabel(ext) {
  const e = String(ext || "").toLowerCase();
  if (["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"].includes(e)) return "图片";
  if (e === "docx" || e === "doc") return "Word";
  if (e === "md" || e === "markdown") return "MD";
  if (e === "html" || e === "htm") return "HTML";
  if (e === "pdf") return "PDF";
  if (e === "json") return "JSON";
  if (e === "txt") return "TXT";
  return (e || "文件").toUpperCase();
}

function fmtSize(bytes) {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function fmtDate(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function fmtMeta(it) {
  const parts = [];
  if (it.size != null) parts.push(fmtSize(it.size));
  if (it.mtime) parts.push(fmtDate(it.mtime));
  return parts.join(" · ");
}

// ===== 右键菜单 =====
const menu = reactive({ show: false, x: 0, y: 0, item: null });
const menuStyle = computed(() => {
  const w = 170;
  const h = menu.item ? 170 : 92;
  const x = Math.min(menu.x, window.innerWidth - w - 8);
  const y = Math.min(menu.y, window.innerHeight - h - 8);
  return { left: Math.max(4, x) + "px", top: Math.max(4, y) + "px" };
});

function closeMenu() {
  menu.show = false;
  menu.item = null;
}

function openItemMenu(it, e) {
  menu.show = true;
  menu.x = e.clientX;
  menu.y = e.clientY;
  menu.item = it;
}

function openBlankMenu(e) {
  menu.show = true;
  menu.x = e.clientX;
  menu.y = e.clientY;
  menu.item = null;
}

async function menuOpenFile() {
  const it = menu.item;
  closeMenu();
  if (!it || it.isDir) return;
  const res = await openFileApi(absOf(it.rel));
  if (!res?.ok) toast(res?.error || "打开文件失败", "error");
}

async function menuOpenFolder() {
  const it = menu.item;
  closeMenu();
  if (!it) return;
  if (it.isDir) {
    // 打开文件夹本身
    const res = await openFolderDirect(absOf(it.rel));
    if (!res?.ok) toast(res?.error || "打开文件夹失败", "error");
  } else {
    // 定位选中该文件（资源管理器）
    const res = await openFolderApi(absOf(it.rel));
    if (!res?.ok) toast(res?.error || "打开文件夹失败", "error");
  }
}

function copyText(text) {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0;pointer-events:none;";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    if (ok) toast("已复制路径");
    else toast("复制失败", "error");
  } catch {
    toast("复制失败", "error");
  }
}

function menuCopyPath() {
  const it = menu.item;
  closeMenu();
  if (!it) return;
  copyText(absOf(it.rel));
}

// ===== 新建知识点 =====
const newShow = ref(false);
const newDir = ref("");

function menuNew() {
  const it = menu.item;
  closeMenu();
  newDir.value = it ? (it.isDir ? it.rel : currentDir.value) : currentDir.value;
  newShow.value = true;
}

async function onCreated() {
  const target = newDir.value || "";
  await loadDir(target);
}

function menuRefresh() {
  closeMenu();
  loadDir(currentDir.value);
}

// ===== 生命周期 =====
function onWinPointerDown(e) {
  if (!menu.show) return;
  // 点在菜单内部不关闭：否则 pointerdown 先卸载菜单，click 永远不触发（右键菜单项点了没反应）
  const t = e.target;
  if (t && typeof t.closest === "function" && t.closest(".kb-menu")) return;
  closeMenu();
}
function onWinKeydown(e) {
  if (e.key === "Escape" && menu.show) closeMenu();
}

onMounted(() => {
  loadConfig();
  window.addEventListener("pointerdown", onWinPointerDown);
  window.addEventListener("keydown", onWinKeydown);
  window.addEventListener("resize", onWinPointerDown);
});
onUnmounted(() => {
  window.removeEventListener("pointerdown", onWinPointerDown);
  window.removeEventListener("keydown", onWinKeydown);
  window.removeEventListener("resize", onWinPointerDown);
});
</script>

<style scoped>
.kb-page {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 14px 28px 22px;
  overflow: hidden;
}
.kb-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--text-tertiary);
  font-size: 13px;
}
.kb-error {
  color: var(--danger);
}
.kb-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid var(--border);
  border-top-color: var(--accent-warm);
  border-radius: 50%;
  animation: kb-spin 0.8s linear infinite;
}
@keyframes kb-spin {
  to { transform: rotate(360deg); }
}
.kb-link-btn {
  border: none;
  background: transparent;
  color: var(--link);
  cursor: pointer;
  font-size: 13px;
  text-decoration: underline;
}
.kb-empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}
.kb-empty-board {
  width: min(520px, 90%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 40px 32px;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-sm);
  text-align: center;
}
.kb-empty-icon {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--accent-warm);
  background: var(--accent-warm-subtle);
}
.kb-empty-title {
  font-size: 16px;
  font-weight: 700;
  color: var(--text);
}
.kb-empty-desc {
  font-size: 13px;
  color: var(--text-secondary);
  line-height: 1.7;
}
.kb-btn-primary {
  margin-top: 6px;
  border: 1px solid var(--accent);
  background: var(--accent);
  color: #fff;
  border-radius: var(--radius-sm);
  padding: 8px 20px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.kb-btn-primary:hover {
  background: var(--accent-hover);
}
.kb-btn-primary:disabled {
  opacity: 0.6;
  cursor: default;
}

/* 头部：返回上一级 + 面包屑 + 工具按钮 */
.kb-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border-light);
  margin-bottom: 14px;
}
.kb-head-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}
.kb-head-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.kb-search {
  position: relative;
  display: flex;
  align-items: center;
}
.kb-search-icon {
  position: absolute;
  left: 8px;
  color: var(--text-tertiary);
  pointer-events: none;
}
.kb-search-input {
  width: 168px;
  height: 30px;
  padding: 0 24px 0 26px;
  font-size: 12.5px;
  color: var(--text);
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  outline: none;
}
.kb-search-input:focus {
  border-color: var(--accent-warm);
}
.kb-search-clear {
  position: absolute;
  right: 5px;
  border: none;
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  padding: 3px;
}
.kb-search-clear:hover {
  color: var(--text);
}
.kb-sort-select {
  height: 30px;
  padding: 0 6px;
  font-size: 12.5px;
  color: var(--text-secondary);
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  outline: none;
  cursor: pointer;
}
.kb-back-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 1px solid var(--border-light);
  background: var(--bg-card);
  color: var(--text-secondary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all var(--duration-fast) var(--ease-out);
}
.kb-back-btn:hover:not(:disabled) {
  background: var(--bg-hover);
  color: var(--text);
}
.kb-back-btn:disabled {
  opacity: 0.4;
  cursor: default;
}
.kb-crumb {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  font-size: 12.5px;
}
.kb-crumb-seg {
  border: none;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  padding: 2px 4px;
  border-radius: 4px;
  font-size: 12.5px;
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.kb-crumb-seg:hover {
  background: var(--bg-hover);
  color: var(--text);
}
.kb-crumb-root {
  font-weight: 700;
  color: var(--text);
}
.kb-crumb-sep {
  color: var(--text-tertiary);
  flex-shrink: 0;
}
.kb-tool-btn {
  border: 1px solid var(--border-light);
  background: var(--bg-card);
  color: var(--text-secondary);
  border-radius: var(--radius-sm);
  padding: 5px 12px;
  font-size: 12.5px;
  cursor: pointer;
  transition: all var(--duration-fast) var(--ease-out);
}
.kb-tool-btn:hover:not(:disabled) {
  background: var(--bg-hover);
  color: var(--text);
}
.kb-tool-btn:disabled {
  opacity: 0.6;
  cursor: default;
}

/* 目录区 */
.kb-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 2px;
}
.kb-empty-dir {
  padding: 40px 0;
  text-align: center;
  color: var(--text-tertiary);
  font-size: 13px;
}
/* 文件夹区：图标 + 名称单行排列 */
.kb-folders {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  padding-bottom: 12px;
  margin-bottom: 18px;
  border-bottom: 1px dashed var(--border-light);
}
.kb-folder-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px 5px 6px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: background var(--duration-fast) var(--ease-out);
}
.kb-folder-item:hover {
  background: var(--bg-hover);
}
.kb-folder-glyph {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
}
.kb-folder-glyph .folder-back {
  fill: #e3a12f;
}
.kb-folder-glyph .folder-front {
  fill: #ffd166;
}
.kb-folder-name {
  font-size: 13.5px;
  font-weight: 500;
  line-height: 1.4;
  color: var(--text);
  word-break: break-word;
}
/* 知识点区：无外层卡片，只有白色预览页 + 居中文件名 */
.kb-files {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 22px 18px;
  align-content: start;
  align-items: start;
}
.kb-knowledge {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  cursor: pointer;
}
.kb-preview-page {
  width: 100%;
  height: 220px;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  overflow: hidden;
  display: flex;
  align-items: stretch;
  justify-content: center;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
  transition: transform var(--duration-fast) var(--ease-out), box-shadow var(--duration-fast) var(--ease-out), border-color var(--duration-fast) var(--ease-out);
}
.kb-knowledge:hover .kb-preview-page {
  transform: translateY(-2px);
  border-color: var(--border);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.1);
}
.kb-preview-page-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.kb-card-preview {
  width: 100%;
  height: 100%;
  padding: 10px 12px;
  overflow: hidden;
  pointer-events: none;
  text-align: left;
}
.kb-preview-html {
  font-size: 11px;
  line-height: 1.55;
  color: var(--text);
  word-break: break-word;
}
.kb-preview-html :deep(h1) { font-size: 15px; margin: 0 0 4px; }
.kb-preview-html :deep(h2) { font-size: 13.5px; margin: 0 0 3px; }
.kb-preview-html :deep(h3) { font-size: 12px; margin: 0 0 3px; }
.kb-preview-html :deep(p) { margin: 0 0 4px; }
.kb-preview-html :deep(ul),
.kb-preview-html :deep(ol) { margin: 0 0 4px; padding-left: 16px; }
.kb-preview-html :deep(li) { margin: 0 0 1px; }
.kb-preview-html :deep(pre) { margin: 0 0 4px; white-space: pre-wrap; }
.kb-preview-html :deep(code) { font-family: var(--font-mono); }
.kb-preview-html :deep(blockquote) { margin: 0 0 4px; padding-left: 8px; border-left: 2px solid var(--border); }
.kb-preview-html :deep(table) { border-collapse: collapse; }
.kb-preview-html :deep(th),
.kb-preview-html :deep(td) { border: 1px solid var(--border-light); padding: 1px 4px; }
.kb-preview-html :deep(img) { max-width: 100%; }
.kb-preview-text {
  font-family: var(--font-mono);
  font-size: 10.5px;
  line-height: 1.6;
  color: var(--text-secondary);
  white-space: pre-wrap;
  word-break: break-word;
  display: -webkit-box;
  -webkit-line-clamp: 13;
  -webkit-box-orient: vertical;
}
.kb-preview-skeleton {
  width: 100%;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  justify-content: flex-start;
}
.kb-preview-skeleton span {
  height: 8px;
  border-radius: 4px;
  background: var(--bg-hover);
  animation: kb-skeleton 1.2s ease-in-out infinite;
}
.kb-preview-skeleton span:nth-child(1) { width: 85%; }
.kb-preview-skeleton span:nth-child(2) { width: 68%; }
.kb-preview-skeleton span:nth-child(3) { width: 78%; }
.kb-preview-skeleton span:nth-child(4) { width: 50%; }
@keyframes kb-skeleton {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 1; }
}
.kb-file-fallback {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--text-tertiary);
}
.kb-file-icon {
  width: 40px;
  height: 40px;
}
.kb-file-ext {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: var(--text-tertiary);
  text-transform: uppercase;
}
.kb-knowledge-name {
  text-align: center;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.45;
  color: var(--text);
  word-break: break-word;
  overflow-wrap: anywhere;
  white-space: normal;
}

/* 右键菜单 */
.kb-menu {
  position: fixed;
  z-index: 4000;
  min-width: 162px;
  padding: 4px;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  display: flex;
  flex-direction: column;
}
.kb-menu-item {
  border: none;
  background: transparent;
  text-align: left;
  padding: 7px 12px;
  font-size: 12.5px;
  color: var(--text);
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.kb-menu-item:hover {
  background: var(--bg-hover);
}
.kb-menu-sep {
  height: 1px;
  margin: 4px 2px;
  background: var(--border-light);
}
</style>
