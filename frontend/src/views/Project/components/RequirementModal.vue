<template>
  <!-- X 关闭走 close（父级只关弹窗不刷新列表）；数据变化类关闭（如编辑期间被删）走 closed-detail（父级刷新） -->
  <FloatPanel
    :model-value="show"
    @update:model-value="emit('update:show', $event)"
    @close="emit('close')"
    :title="panelTitle"
    :default-width="880"
    :default-height="600"
    :min-width="700"
    :min-height="440"
    :clear-screen="mode === 'read'"
    @clear-screen="paperShow = true"
  >
    <!-- ===== 阅读模式：7:3 左内容 + 右关联方案（无评论栏） ===== -->
    <template v-if="mode === 'read'">
      <div class="rq-read">
        <!-- 评论折叠切换（对齐方案弹窗定位：挂在头部层，右上角） -->
        <button
          v-if="mode === 'read'"
          class="rq-comments-toggle"
          :class="{ folded: commentsCollapsed }"
          :title="commentsCollapsed ? '展开评论' : '收起评论'"
          @click="commentsCollapsed = !commentsCollapsed"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <path v-if="!commentsCollapsed" d="M15 18l-6-6 6-6"></path>
            <path v-else d="M9 18l6-6-6-6"></path>
          </svg>
        </button>
        <div class="rq-head">
          <div class="rq-head-nav">
            <button v-if="canPrev" class="rq-nav-btn" title="上一条" @click="emit('prev')">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <button v-if="canNext" class="rq-nav-btn" title="下一条" @click="emit('next')">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
          </div>
          <span class="rq-head-title">{{ req?.name || "需求" }}</span>
          <div class="rq-head-ops">
            <!-- 状态下拉：三态自由切换（对齐方案弹窗） -->
            <el-select
              v-model="statusVal"
              size="small"
              style="width: 104px"
              :disabled="statusSaving"
              @change="onStatusChange"
            >
              <el-option v-for="s in REQUIREMENT_STATUSES" :key="s" :label="s" :value="s" />
            </el-select>
            <button class="pm-icon-btn" title="刷新" @click="refreshDetail">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
            </button>
            <button class="pm-icon-btn" title="版本历史" @click="versionShow = true">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
            </button>
            <button v-if="req?.status === '待处理'" class="pm-icon-btn" title="编辑" @click="enterEdit">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
            <button v-if="req?.status !== '已完成'" class="pm-icon-btn pm-icon-danger" title="删除" @click="askDelete">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-2 14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
            </button>
          </div>
        </div>
        <div class="rq-grid" :class="{ 'rq-grid-folded': commentsCollapsed }">
          <!-- 左：需求内容（富文本只读渲染 + 划词引用气泡），关联方案收在内容底部 -->
          <div class="rq-content sb-hover" ref="richContainer">
            <div
              v-if="req?.description"
              class="rich-view rq-rich"
              v-html="formatDescription(req.description)"
              @click="onRichViewClick"
            ></div>
            <div v-else class="rq-content-empty">暂无内容</div>
            <!-- 关联方案（需求↔方案多对多）：样式对齐方案详情的关联需求（内容底部区块）；超链接点击层叠打开方案详情弹窗 -->
            <div class="rq-plans">
              <div class="rq-plans-title">关联方案（{{ req?.plans?.length || 0 }}）</div>
              <div v-if="!req?.plans?.length" class="rq-plans-empty">暂无关联方案，编辑需求可关联方案</div>
              <div v-for="pl in req?.plans || []" :key="pl.id" class="rq-plan-item">
                <span class="rq-plan-dot" :class="`dot-${planStatusKey(pl.status)}`"></span>
                <a href="javascript:void(0)" class="rq-plan-title rq-link" :title="`打开方案详情：${pl.title}`" @click.stop="openPlanDetail(pl)">{{ pl.title }}</a>
                <span class="rq-plan-status">{{ pl.status }}</span>
              </div>
            </div>
            <!-- 划词引用气泡：选中文字后弹出；mousedown 防止选区折叠触发隐藏 -->
            <div v-if="quoteBubble" class="quote-bubble" :style="{ left: quoteBubble.x + 'px', top: quoteBubble.y + 'px' }">
              <button class="quote-bubble-btn" @mousedown.prevent @click="quoteNow">引用</button>
            </div>
          </div>
          <!-- 右：评论（公共 CommentPanel，V2.6） -->
          <CommentPanel
            v-show="!commentsCollapsed"
            ref="commentPanel"
            :project-id="projectId"
            target-type="requirement"
            :target-id="currentId || ''"
            :locatable-ids="locatableIds"
            @loaded="onCommentsLoaded"
            @changed="emit('changed')"
            @quoted="onQuoted"
            @locate-quote="locateQuoteInBody"
            @quote-removed="onQuoteRemoved"
          />
        </div>
      </div>
    </template>
    <!-- ===== 编辑模式（新建 / 编辑共用） =====
         布局：标题 + 优先级同行（优先级居右）；富文本撑满剩余；关联方案最后一行 -->
    <template v-else>
      <div class="rq-edit">
        <div class="rq-edit-head">
          <input v-model="form.name" class="rq-edit-title" placeholder="需求名称" maxlength="50" />
          <el-select v-model="form.priority" size="small" style="width: 80px">
            <el-option v-for="p in PRIORITY_OPTIONS" :key="p" :label="p" :value="p" />
          </el-select>
        </div>
        <div class="rq-edit-body">
          <component
            :is="editorComp"
            v-model="form.description"
            :project-id="projectId"
            placeholder="需求描述：背景、验收标准……"
          />
        </div>
        <div class="rq-edit-plans">
          <el-select
            v-model="form.planIds"
            multiple
            filterable
            size="small"
            style="width: 100%"
            :placeholder="plans.length ? '关联方案（多选）' : '项目暂无方案'"
          >
            <el-option v-for="pl in plans" :key="pl.id" :label="pl.title" :value="pl.id" />
          </el-select>
        </div>
        <div class="rq-edit-footer">
          <button class="pm-btn" @click="cancelEdit">取消</button>
          <button class="pm-btn pm-btn-save" :disabled="saving || !form.name.trim()" @click="save">
            {{ saving ? "保存中…" : "保存" }}
          </button>
        </div>
      </div>
    </template>

    <el-image-viewer v-if="viewerVisible" :url-list="[viewerSrc]" @close="viewerVisible = false" />
  </FloatPanel>

  <!-- 清屏阅读：整视口白纸，仅标题 + 详情；ESC 退回普通弹窗 -->
  <PaperReader
    :show="paperShow"
    :title="req?.name || '需求'"
    :content="req?.description || ''"
    @update:show="paperShow = $event"
  />

  <!-- 关联方案详情弹窗（层叠打开，多实例并存：异步加载避免循环依赖）
    v-if 按需挂载：与 PlanModal 互相异步引用，常挂载会形成无限组件实例递归导致页面卡死 -->
  <PlanModalAsync
    v-if="planModal.show"
    :show="planModal.show"
    :project-id="projectId"
    :plan-id="planModal.id"
    mode="read"
    @update:show="planModal.show = $event"
    @close="planModal.show = false"
  />

  <!-- 版本历史弹窗 -->
  <VersionModal
    :show="versionShow"
    :project-id="projectId"
    target-type="requirement"
    :target-id="currentId || ''"
    @update:show="versionShow = $event"
    @close="versionShow = false"
    @restored="onVersionRestored"
  />
</template>

<script setup>
import { ref, computed, watch, nextTick, defineAsyncComponent } from "vue";
import FloatPanel from "../../../components/FloatPanel.vue";
import PaperReader from "../../../components/PaperReader.vue";
import { confirmDialog } from "../../../utils/confirm.js";
import { listPlans, getPlan } from "../../../api/modules/plan.js";
import { listRequirements, getRequirement, createRequirement, updateRequirement, updateRequirementStatus, deleteRequirement } from "../../../api/modules/requirement.js";
import { applyQuoteAnchor } from "../../../api/modules/comment.js";
import { toast } from "../../../toast.js";
import { formatDescription } from "../../../utils/text.js";
import { useRichImagePreview } from "../../../utils/richImagePreview.js";
import { createRichEditor } from "../../../utils/asyncEditor.js";
import { planStatusKey } from "../../../utils/planStatus.js";
import CommentPanel from "./CommentPanel.vue";
import VersionModal from "./VersionModal.vue";
const PlanModalAsync = defineAsyncComponent(() => import("./PlanModal.vue"));
import { useQuoteSelection } from "../../../utils/useQuoteSelection.js";
import { applyQuoteToDom, wrapQuoteInHtml, unwrapQuoteFromDom, unwrapQuoteInHtml, quoteIdFromEvent } from "../../../utils/quoteComment.js";

const props = defineProps({
  show: { type: Boolean, default: false },
  projectId: { type: String, default: "" },
  requirementId: { type: String, default: null }, // null = 新建
  mode: { type: String, default: "read" }, // read | edit（初始模式）
  canPrev: { type: Boolean, default: false }, // 列表首条为 false
  canNext: { type: Boolean, default: false }, // 列表末条为 false
});
const emit = defineEmits(["close", "changed", "update:show", "prev", "next", "saved", "created", "edit-cancel", "closed-detail", "mode-change"]);

const editorComp = createRichEditor();
const { viewerVisible, viewerSrc, onRichClick } = useRichImagePreview();

const PRIORITY_OPTIONS = ["P0", "P1", "P2", "P3", "P4", "P5"];

const mode = ref(props.mode);
const paperShow = ref(false);
// 关闭普通弹窗时一并收掉清屏阅读，避免下次打开残留
watch(() => props.show, (v) => { if (!v) paperShow.value = false; });
// 当前需求 id（新建保存后内部推进；props.requirementId 只作初始/父级更新来源）
const currentId = ref(props.requirementId);
const req = ref(null);
const saving = ref(false);
const commentPanel = ref(null); // 公共评论面板
const commentsCollapsed = ref(true); // 评论折叠：有评论展开，无评论闭合
const versionShow = ref(false); // 版本历史弹窗

// 状态（阅读模式头部下拉切换：待处理可流转，终态冻结）
const REQUIREMENT_STATUSES = ["待处理", "已完成", "已取消"];
const statusVal = ref("待处理");
const statusSaving = ref(false);
watch(req, (v) => { if (v) statusVal.value = v.status; });
async function onStatusChange(status) {
  if (!currentId.value || status === req.value?.status) return;
  statusSaving.value = true;
  const res = await updateRequirementStatus(props.projectId, currentId.value, { status });
  statusSaving.value = false;
  if (res?.ok) {
    toast(`已标记为「${status}」`);
    req.value = res.data;
    statusVal.value = res.data.status;
    emit("changed");
  } else {
    statusVal.value = req.value?.status || "待处理"; // 失败回滚
    toast(res?.error || "状态流转失败", "error");
  }
}

// 编辑表单
const form = ref({ name: "", description: "", priority: "P3", planIds: [] });

// 方案数据源（关联多选）
const plans = ref([]);
async function loadPlans() {
  if (!props.projectId) return;
  const res = await listPlans(props.projectId);
  if (res?.ok) plans.value = res.data.items || [];
}

/** 版本还原后刷新详情（内容可能已变） */
function onVersionRestored() {
  loadDetail();
  emit("changed");
}

// ===== 关联方案超链接：点击层叠打开方案详情弹窗（目标不存在提示，旧弹窗保留对照） =====
const planModal = ref({ show: false, id: null });
async function openPlanDetail(pl) {
  if (!pl?.id) return;
  const res = await getPlan(props.projectId, pl.id, { silent: true });
  if (!res?.ok) return toast("关联对象不存在", "error");
  planModal.value = { show: true, id: pl.id };
}

const panelTitle = computed(() => {
  if (mode.value === "edit") return req.value ? "编辑需求" : "新建需求";
  return "需求详情";
});

// ===== 评论（数据内聚在 CommentPanel）=====
/** 扫描正文引用标注：正文 DOM 就绪后调用；无标注的引用退化为纯文字引用（灰显不可定位） */
function scanLocatableQuotes() {
  nextTick(() => {
    const container = richContainer.value;
    if (!container) { locatableIds.value = []; return; }
    const ids = new Set();
    container.querySelectorAll("[data-quote-comment]").forEach((el) => ids.add(el.getAttribute("data-quote-comment")));
    locatableIds.value = [...ids];
  });
}

function onCommentsLoaded(count) {
  commentsCollapsed.value = count === 0;
  scanLocatableQuotes();
}

// 正文与评论是两条互不等待的异步加载链：评论先到时正文尚未渲染，扫描得空集 → 首开全部误判灰显。
// 后到方（正文加载完/更新）触发重扫，消除首开竞态；重复扫描幂等无害
watch(req, () => scanLocatableQuotes());
// 评论删除确认（CommentPanel 回调）：直接用 confirmDialog，天然返回 Promise<boolean>
function onCommentAsk() {
  return confirmDialog({ message: `删除这条评论？`, confirmText: "删除" });
}
watch(commentPanel, (panel) => panel?.setConfirmHandler?.(onCommentAsk), { immediate: true });

// ===== 划词引用评论=====
const richContainer = ref(null);
// 正文中有引用标注的评论 id 集合（onCommentsLoaded 后扫描）；无标注的引用评论灰显不可定位（Agent 批量加评论场景）
const locatableIds = ref(null);
const { bubble: quoteBubble, takeAnchor } = useQuoteSelection(richContainer, {
  enabled: () => mode.value === "read",
});

/** 气泡【引用】：展开评论面板，输入框挂起引用锚 */
function quoteNow() {
  const anchor = takeAnchor();
  if (!anchor) return;
  commentsCollapsed.value = false;
  nextTick(() => commentPanel.value?.beginQuote(anchor));
}

/** 评论提交成功（带引用）：DOM 立即打高亮 → 走专用 anchor 接口持久化（不受状态冻结限制） */
async function onQuoted({ comment, anchor }) {
  const container = richContainer.value?.querySelector(".rich-view");
  const ok = container ? applyQuoteToDom(container, anchor, comment.id) : false;
  const newHtml = ok
    ? container.innerHTML
    : wrapQuoteInHtml(req.value?.description, anchor, comment.id);
  const res = await applyQuoteAnchor(props.projectId, comment.id, { content: newHtml });
  if (res?.ok) req.value = { ...req.value, description: newHtml };
  else toast(res?.error || "引用标注保存失败", "error");
}

/** 删除带引用的评论：清理正文高亮 + 持久化（同走 anchor 接口） */
async function onQuoteRemoved(commentId) {
  const container = richContainer.value?.querySelector(".rich-view");
  if (!container) return;
  const had = unwrapQuoteFromDom(container, commentId);
  if (!had) return;
  const newHtml = unwrapQuoteInHtml(container.innerHTML, commentId);
  const res = await applyQuoteAnchor(props.projectId, commentId, {
 // 评论已删除，回传目标归属供后端清理模式校验
    content: newHtml, targetType: "requirement", targetId: req.value?.id,
  });
  if (res?.ok) req.value = { ...req.value, description: newHtml };
}

/** 点击正文高亮 → 评论面板定位到对应评论 */
function locateCommentFromQuote(e) {
  const id = quoteIdFromEvent(e);
  if (!id) return;
  commentsCollapsed.value = false;
  nextTick(() => commentPanel.value?.scrollToComment(id));
}

/** 点击评论引用块 → 正文高亮定位 + 闪烁；孤立引用提示 */
function locateQuoteInBody(c) {
  const container = richContainer.value;
  if (!container) return;
  const marks = container.querySelectorAll(`[data-quote-comment="${c.id}"]`);
  if (!marks.length) {
    toast("原文已修改或删除，无法定位", "error");
    return;
  }
  commentsCollapsed.value = false;
  marks[0].scrollIntoView({ behavior: "smooth", block: "center" });
  marks.forEach((m) => m.classList.add("qc-flash"));
  setTimeout(() => marks.forEach((m) => m.classList.remove("qc-flash")), 1400);
}

/** 点击正文富文本：引用高亮 → 定位评论；图片 → 预览 */
function onRichViewClick(e) {
  locateCommentFromQuote(e);
  onRichClick(e);
}

let loadSeq = 0; // 详情加载竞态防护：仅最新一次请求的响应可写入
async function loadDetail() {
  if (!currentId.value) return;
  const seq = ++loadSeq;
  const res = await getRequirement(props.projectId, currentId.value);
  if (seq !== loadSeq) return; // 过期响应丢弃，避免旧请求覆盖新结果
  if (res?.ok) {
    req.value = res.data;
    // 评论折叠默认态：有评论默认展开，无评论默认闭合（评论数据由 CommentPanel 自拉）
    commentsCollapsed.value = (res.data.comments || []).length === 0;
    form.value = {
      name: res.data.name || "",
      description: res.data.description || "",
      priority: res.data.priority || "P3",
      planIds: [...(res.data.planIds || [])],
    };
  } else {
 // ：详情接口返回不存在（编辑期间被删）→ toast + 回列表刷新 + 关弹窗，不白屏
    toast(res?.error || "加载失败", "error");
    emit("closed-detail");
    emit("close");
  }
}

/** 刷新：重新拉取详情 + 评论（不关弹窗，不切模式） */
async function refreshDetail() {
  if (!currentId.value) return;
  await loadDetail();
  commentPanel.value?.load?.();
}

function init() {
  mode.value = props.mode;
  currentId.value = props.requirementId;
  req.value = null;
  form.value = { name: "", description: "", priority: "P3", planIds: [] };
  loadPlans(); // 打开时加载方案数据源（关联多选选项）
  if (currentId.value) loadDetail();
  else mode.value = "edit"; // 新建直接进编辑模式
}
watch(() => props.show, (v) => { if (v) init(); }, { immediate: true }); // v-if 按需挂载（层叠弹窗）时 show 已为 true，需 immediate 触发初始化
// 弹窗已开时点击列表其他需求：id 变化重新加载（对齐方案弹窗的切换行为）
watch(() => props.requirementId, () => { if (props.show) init(); });
// 模式变化（如详情开着时右键「编辑」同一行）：强制重初始化，切到编辑态
watch(() => props.mode, () => { if (props.show) init(); });

// ===== 保存（新建 / 编辑） =====
async function save() {
  if (!form.value.name.trim()) return toast("请输入需求名称", "error");
  saving.value = true;
  const body = {
    name: form.value.name,
    description: form.value.description,
    priority: form.value.priority,
    planIds: form.value.planIds,
  };
  const isEdit = !!currentId.value;
  const res = isEdit
    ? await updateRequirement(props.projectId, currentId.value, body)
    : await createRequirement(props.projectId, body);
  saving.value = false;
  if (!res?.ok) return toast(res?.error || "保存失败", "error");
  toast(isEdit ? "已更新需求" : "已创建需求");
 // ：编辑保存交给父级决定「回落详情」或「关弹窗刷新」；新建由父级关弹窗刷新
  if (isEdit) emit("saved", currentId.value);
  else emit("created");
}

function cancelEdit() {
 // ：编辑取消交给父级决定「回落详情」或「关弹窗」
  emit("edit-cancel");
}

// 详情内点编辑：切内部编辑态 + 通知父级记录来源
function enterEdit() {
  mode.value = "edit";
  emit("mode-change", "edit");
}

// ===== 删除 =====
async function askDelete() {
  const ok = await confirmDialog({ message: `确认删除需求「${req.value?.name}」？关联方案不受影响。`, confirmText: "删除" });
  if (!ok || !currentId.value) return;
  const res = await deleteRequirement(props.projectId, currentId.value);
  if (res?.ok) {
    toast("已删除需求");
    emit("changed");
    emit("close");
  } else {
    toast(res?.error || "删除失败", "error");
  }
}

defineExpose({ loadDetail });
</script>

<style scoped>
/* ===== 阅读模式 ===== */
.rq-read {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.rq-head {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 16px 12px;
  border-bottom: 0.5px solid var(--border-light);
  flex-shrink: 0;
}
/* 导航按钮：工具栏最左侧，键间呼吸间距 */
.rq-head-nav {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}
.rq-head-title {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  max-width: 55%;
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 详情切换箭头按钮（左右两侧） */
.rq-nav-btn {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 0.5px solid var(--border);
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  transition: all var(--duration-fast) var(--ease-out);
}
.rq-nav-btn:hover {
  background: var(--bg-hover);
  color: var(--text);
}
.rq-head-ops {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

/* 操作图标按钮（对齐方案弹窗） */
.pm-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 0.5px solid var(--border);
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
}
.pm-icon-btn:hover {
  background: var(--bg-hover);
}
.pm-icon-danger {
  color: var(--status-delay-text);
}

.rq-read {
  position: relative; /* 评论折叠按钮定位基准（对齐方案弹窗） */
}
/* 横向分栏（内容 + 评论面板），折叠时评论隐藏内容占满 */
.rq-grid {
  flex: 1;
  min-height: 0;
  display: flex;
  padding: 16px;
}
.rq-comments-toggle {
  position: absolute;
  top: 48px;
  right: 6px;
  z-index: 20;
  width: 26px;
  height: 26px;
  border: 0.5px solid var(--border);
  border-radius: 50%;
  background: var(--bg-card);
  color: var(--text-tertiary);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: var(--shadow-sm);
  transition: all var(--duration-fast) var(--ease-out);
}
.rq-comments-toggle:hover { color: var(--text); background: var(--bg-hover); }
.rq-comments-toggle.folded { right: 12px; }
.rq-grid-folded .rq-content { border-right: none; }
.rq-content {
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  font-size: 13px;
  color: var(--text);
  line-height: 1.7;
  padding-right: 16px;
  border-right: 0.5px solid var(--border);
  position: relative; /* 划词引用气泡定位基准 */
}
.rq-rich { padding-right: 4px; }
.rq-content-empty {
  color: var(--text-tertiary);
  font-size: 13px;
}

/* 关联方案：内容底部区块（对齐方案详情的关联需求样式） */
.rq-plans {
  margin-top: 14px;
  border-top: 0.5px solid var(--border);
  padding-top: 10px;
}
.rq-plans-title {
  font-size: 11px;
  font-weight: 700;
  color: var(--text-secondary);
  margin-bottom: 6px;
  letter-spacing: 0.02em;
}
.rq-plans-empty {
  font-size: 12px;
  color: var(--text-tertiary);
  line-height: 1.6;
}
.rq-plan-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 0;
  font-size: 12px;
}
.rq-plan-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}
.rq-plan-dot.dot-草稿 { background: var(--text-tertiary); }
.rq-plan-dot.dot-进行中 { background: var(--accent-warm); }
.rq-plan-dot.dot-已采纳 { background: #2ea043; }
.rq-plan-dot.dot-已废弃 { background: var(--border); }
.rq-plan-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text);
}
/* 关联方案超链接（点击层叠打开方案详情）：title 有 flex:1 撑满整行，
   不能用 border-bottom（会拉出超长虚线），改用 text-decoration 只贴文字 */
.rq-link {
  color: var(--text);
  text-decoration: underline;
  text-decoration-style: dashed;
  text-decoration-color: var(--border);
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
  cursor: pointer;
}
.rq-link:hover { color: var(--accent); text-decoration-color: var(--accent); }
.rq-plan-status {
  margin-left: auto;
  font-size: 11px;
  color: var(--text-tertiary);
  flex-shrink: 0;
}

/* ===== 编辑模式 ===== */
.rq-edit {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.rq-edit-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px 12px;
  border-bottom: 0.5px solid var(--border);
  margin-bottom: 12px;
  flex-shrink: 0;
}
.rq-edit-title {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
  font-family: inherit;
  padding: 4px 2px;
}
.rq-edit-title:focus {
  outline: 1px dashed var(--text-tertiary);
  outline-offset: 2px;
}
.rq-edit-title::placeholder { color: var(--text-tertiary); }
/* 富文本：上下左右撑满剩余空间（选择器对齐 RichEditor 真实类名 .rich-editor / .rich-content） */
.rq-edit-body {
  flex: 1;
  min-height: 0;
  padding: 12px 16px;
  display: flex;
}
.rq-edit-body :deep(.rich-editor) {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
}
.rq-edit-body :deep(.rich-content) {
  flex: 1;
  min-height: 0;
  max-height: none;
  overflow-y: auto;
}
/* 关联方案：最后一行（富文本下方、footer 上方），下拉加高便于点选 */
.rq-edit-plans {
  padding: 0 16px 12px;
  flex-shrink: 0;
}
.rq-edit-plans :deep(.el-select__wrapper) {
  min-height: 38px;
}
.rq-edit-plans :deep(.el-select__selection) {
  min-height: 34px;
}
.rq-edit-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 16px 16px;
  border-top: 0.5px solid var(--border-light);
  flex-shrink: 0;
}
.pm-btn {
  border: 0.5px solid var(--border);
  background: transparent;
  color: var(--text);
  border-radius: 6px;
  padding: 6px 14px;
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
}
.pm-btn:hover { background: var(--bg-hover); }
.pm-btn-save {
  background: var(--text);
  color: var(--bg-card);
  border-color: var(--text);
  font-weight: 600;
}
.pm-btn-save:hover { background: var(--text); opacity: 0.85; }
.pm-btn-save:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
