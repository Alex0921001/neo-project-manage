<template>
  <FloatPanel
    v-model="visible"
    :title="detailView?.name || '验证详情'"
    :default-width="720"
    :default-height="560"
    @close="onClose"
  >
    <div class="vd-body" v-if="detailView">
      <!-- 基础信息区：关联方案/任务/备注/进度 -->
      <div class="vd-meta">
        <div class="vd-info">
          <div class="vd-info-row" v-if="detailView.planNames.length">
            <span class="vd-info-label">关联方案</span>
            <span class="vd-info-value">{{ detailView.planNames.map((x) => x.name).join("、") }}</span>
          </div>
          <div class="vd-info-row" v-if="detailView.taskNames.length">
            <span class="vd-info-label">关联任务</span>
            <span class="vd-info-value">{{ detailView.taskNames.map((x) => x.name).join("、") }}</span>
          </div>
          <div class="vd-info-row">
            <span class="vd-info-label">备注</span>
            <span class="vd-info-value">{{ detailView.note || "—" }}</span>
          </div>
          <div class="vd-info-row">
            <span class="vd-info-label">进度</span>
            <span class="vd-info-value vd-progress-num">{{ detailView.progress.done }}/{{ detailView.progress.total }}</span>
          </div>
        </div>
      </div>
      <div class="vd-groups">
        <div v-for="g in groupedItems" :key="g.name" class="vgroup">
          <div class="vgroup-head" @click="toggleGroup(g.name)">
            <span class="vgroup-arrow" :class="{ folded: foldedGroups.has(g.name) }">
              <svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 3 L5 7 L8 3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
            </span>
            <span class="vgroup-name">{{ g.name }}</span>
            <span class="vgroup-count" :class="{ 'vgroup-count-done': g.done === g.total && g.total > 0 }">{{ g.done }}/{{ g.total }}{{ g.done === g.total && g.total > 0 ? " ✓" : "" }}</span>
            <button class="vgroup-clear" title="清空本组全部验证项" @click.stop="askClearGroup(g)">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
          <div v-show="!foldedGroups.has(g.name)" class="vgroup-body">
            <div v-for="it in g.items" :key="it.id" class="vitem">
              <button
                class="vitem-check"
                :class="{ done: it.status }"
                :title="it.status ? '点击退回（会写入审计）' : '点击通过（会写入审计）'"
                @click="toggleItem(it)"
              >
                <svg v-if="it.status" width="10" height="10" viewBox="0 0 12 12"><path d="M2.5 6.2 L5 8.8 L9.5 3.5" fill="none" stroke="#FFFDF7" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </button>
              <template v-if="editingId === it.id">
                <input v-model="editDraft" class="vitem-edit" @keydown.enter.prevent="saveEdit(it)" @keydown.esc="cancelEdit" />
                <input
                  v-if="it.kind === 'agent' || it.kind === 'assertion'"
                  v-model="editInstruction"
                  class="vitem-edit"
                  :placeholder="it.kind === 'agent' ? '验证指令（Agent 执行依据）' : '断言定义 JSON（{target,field,op,value}）'"
                  :title="it.kind === 'agent' ? 'Agent 执行验证的依据，留空则仅保留内容' : '断言四元组 JSON，留空则仅保留内容'"
                  @keydown.enter.prevent="saveEdit(it)"
                  @keydown.esc="cancelEdit"
                />
                <button class="vitem-op" @click="saveEdit(it)">保存</button>
                <button class="vitem-op" @click="cancelEdit">取消</button>
              </template>
              <template v-else>
                <span
                  v-if="it.kind && it.kind !== 'human'"
                  class="vitem-kind"
                  :class="it.kind === 'agent' ? 'vitem-kind-agent' : 'vitem-kind-assertion'"
                  :title="it.kind === 'agent' ? 'Agent 执行项：执行指令后回填证据' : '数据断言项：后端校验执行'"
                >{{ it.kind === 'agent' ? '⚙ Agent' : '⌘ 断言' }}</span>
                <span
                  v-if="it.kind === 'assertion'"
                  class="vitem-assertion-summary"
                  :title="it.instruction || ''"
                >{{ assertionSummary(it.instruction) || "无效断言定义" }}</span>
                <span
                  class="vitem-content"
                  :class="{ done: it.status, 'has-comment': !!it.comment }"
                  :title="it.comment ? (expandedComments.has(it.id) ? '点击收起评论' : '点击展开评论') : ''"
                  @click="it.comment && toggleComment(it.id)"
                >{{ it.content }}</span>
                <span v-if="it.note" class="vitem-note" :title="it.note">备注: {{ it.note }}</span>
                <span v-if="it.status && it.checkedAt" class="vitem-time">{{ fmtTime(it.checkedAt) }}<template v-if="it.evidence"> · {{ it.evidence.runner }}</template></span>
                <span class="vitem-ops">
                  <button
                    class="vitem-op vitem-op-comment"
                    :class="{ 'has-comment': !!it.comment }"
                    :title="it.comment ? '编辑评论/不通过理由' : '添加评论/不通过理由'"
                    @click.stop="openCommentEditor(it)"
                  >
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                  </button>
                  <button class="vitem-op" title="编辑" @click="startEdit(it)">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                  </button>
                  <button class="vitem-op vitem-op-danger" title="删除" @click="askDeleteItem(it)">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
                  </button>
                </span>
                <div v-if="it.kind === 'agent' && it.instruction" class="vitem-instruction" :title="it.instruction">▸ 指令：{{ it.instruction }}</div>
                <div v-else-if="it.kind === 'assertion'" class="vitem-instruction" :title="it.instruction || ''">▸ 断言：{{ assertionSummary(it.instruction) || "无效断言定义" }}</div>
                <div v-if="it.evidence" class="vitem-evidence">
                  <span class="vitem-evidence-mark">✓</span>
                  <span class="vitem-evidence-summary" :title="it.evidence.summary">{{ it.evidence.summary }}</span>
                  <el-popover v-if="it.evidence.detail" placement="bottom-start" :width="420" trigger="click">
                    <template #reference>
                      <span class="vitem-evidence-link">▸ 证据</span>
                    </template>
                    <div class="vitem-vep">
                      <div class="vitem-vep-head">
                        <span><b>证据</b> · runner: {{ it.evidence.runner }}</span>
                        <span>{{ fmtTime(it.evidence.runAt || it.checkedAt) }}</span>
                      </div>
                      <div class="vitem-vep-row"><span class="vitem-vep-label">summary：</span>{{ it.evidence.summary }}</div>
                      <div v-if="it.evidence.detail" class="vitem-vep-row"><span class="vitem-vep-label">detail：</span><code>{{ it.evidence.detail }}</code></div>
                    </div>
                  </el-popover>
                </div>
                <!-- 验证项评论：有评论时点击内容行展开/收起；此处为展开后的具体内容 -->
                <div v-if="it.comment && expandedComments.has(it.id) && commentEditId !== it.id" class="vitem-comment-box" @click.stop>
                  <span class="vitem-comment-box-label">评论</span>
                  <span class="vitem-comment-box-text">{{ it.comment }}</span>
                </div>
                <!-- 评论编辑区 -->
                <div v-if="commentEditId === it.id" class="vitem-comment-edit" @click.stop>
                  <textarea
                    v-model="commentDraft"
                    class="vitem-comment-input"
                    rows="2"
                    placeholder="填写验证不通过的理由或补充说明（Ctrl + Enter 保存，Esc 取消）"
                    @keydown.ctrl.enter.prevent="saveComment(it)"
                    @keydown.meta.enter.prevent="saveComment(it)"
                    @keydown.esc.stop="cancelComment"
                  ></textarea>
                  <div class="vitem-comment-ops">
                    <button class="vitem-op" @click="cancelComment">取消</button>
                    <button class="vitem-op vitem-op-save" :disabled="commentSaving" @click="saveComment(it)">保存</button>
                  </div>
                </div>
              </template>
            </div>
          </div>
        </div>
        <div v-if="!detailItems.length && !itemsLoading" class="vtab-empty">该对象还没有验证项，在下方录入</div>
      </div>
      <div class="vtab-input">
        <el-select v-model="draftKind" size="small" placeholder="方式" style="width: 88px" title="执行方式：human 人工勾选（Agent / 断言类型由 Agent 工具创建，不在前端录入）">
          <el-option label="人工" value="human" />
        </el-select>
        <el-select v-model="draftCategory" filterable allow-create default-first-option size="small" placeholder="类别" style="width: 130px">
          <el-option v-for="c in knownCategories" :key="c" :label="c" :value="c" />
        </el-select>
        <div class="vt-input-wrap">
          <div class="vt-input-resize" title="拖动扩大输入面积" @pointerdown="onInputResizeStart"></div>
          <textarea
            ref="draftInputEl"
            v-model="draft"
            class="vt-input"
            rows="1"
            :placeholder="draftKind === 'agent' ? '输入 Agent 验证项内容，回车即存…' : draftKind === 'assertion' ? '输入断言项内容，回车即存…' : '输入验证项内容，回车即存…'"
            @keydown.enter="onDraftKeydown"
          ></textarea>
          <input
            v-if="draftKind === 'agent'"
            v-model="draftInstruction"
            class="vt-instruction"
            placeholder="验证指令（可选，Agent 执行依据，如：npm test，检查 fail=0）"
            @keydown.enter="addItem"
          />
          <!-- 断言四元组录入（kind=assertion）：目标/字段/操作符/期望值 → instruction JSON -->
          <div v-if="draftKind === 'assertion'" class="vt-assertion">
            <input v-model="assertForm.target" class="vt-assertion-input vt-assertion-target" placeholder="目标 表名:id，如 comment:36db7c28" @keydown.enter="addItem" />
            <input v-model="assertForm.field" class="vt-assertion-input vt-assertion-field" placeholder="字段，如 quote_anchor" @keydown.enter="addItem" />
            <el-select v-model="assertForm.op" size="small" class="vt-assertion-op" title="断言操作符">
              <el-option v-for="o in ASSERTION_OP_OPTIONS" :key="o.value" :label="o.label" :value="o.value" />
            </el-select>
            <input
              v-if="opNeedsValue(assertForm.op)"
              v-model="assertForm.value"
              class="vt-assertion-input vt-assertion-value"
              placeholder="期望值（可留空）"
              @keydown.enter="addItem"
            />
          </div>
        </div>
      </div>
    </div>
  </FloatPanel>
</template>

<script setup>
import { ref, computed, reactive, watch } from "vue";
import FloatPanel from "../../../components/FloatPanel.vue";
import { listVerificationItems, createVerificationItems, updateVerificationItem, toggleVerificationItem, deleteVerificationItem, clearVerificationGroup, listVerificationCategories } from "../../../api/modules/verification.js";
import { toast } from "../../../toast.js";
import { ASSERTION_OP_OPTIONS, buildAssertionInstruction, assertionSummary, opNeedsValue } from "../../../utils/assertion.js";
import { confirmDialog } from "../../../utils/confirm.js";

const props = defineProps({
  show: { type: Boolean, default: false },
  projectId: { type: String, required: true },
  verification: { type: Object, default: null },
});
const emit = defineEmits(["update:show", "close", "changed"]);

const visible = computed({
  get: () => props.show,
  set: (v) => emit("update:show", v),
});
function onClose() {
  emit("close");
  emit("update:show", false);
}

// ===== 详情数据 =====
const loaded = ref(false);
const itemsLoading = ref(false);
const detailItems = ref([]);
const catList = ref([]);
const detailView = computed(() => {
  const d = props.verification;
  if (!d) return null;
  const base = {
    ...d,
    planNames: d.planNames || [],
    taskNames: d.taskNames || [],
    note: d.note || "",
  };
  if (!loaded.value) return { ...base, progress: d.progress || { done: 0, total: 0 } };
  return {
    ...base,
    progress: { done: detailItems.value.filter((i) => i.status).length, total: detailItems.value.length },
  };
});

// ===== 录入与编辑状态 =====
const draft = ref("");
const draftCategory = ref("功能验证");
const editingId = ref("");
// 验证项评论编辑/展开状态
const commentEditId = ref("");
const commentDraft = ref("");
const commentSaving = ref(false);
const expandedComments = ref(new Set());
const editDraft = ref("");
const editInstruction = ref("");
const draftKind = ref("human");
const draftInstruction = ref("");
// 断言四元组录入（draftKind=assertion）：提交时序列化为 instruction JSON
const assertForm = reactive({ target: "", field: "", op: "not_null", value: "" });
const foldedGroups = ref(new Set());

// 录入下拉：分组管理字典 + 当前验证项已有分类（字典为主，不再硬编码）
const knownCategories = computed(() => {
  const set = new Set(catList.value.map((c) => c.name));
  detailItems.value.forEach((i) => i.category && set.add(i.category));
  return [...set];
});
const groupedItems = computed(() => {
  const map = new Map();
  for (const it of detailItems.value) {
    const name = it.category || "通用";
    if (!map.has(name)) map.set(name, []);
    map.get(name).push(it);
  }
  return [...map.entries()].map(([name, list]) => ({
    name,
    items: list,
    total: list.length,
    done: list.filter((i) => i.status).length,
  }));
});

async function loadItems() {
  const vid = props.verification?.id;
  if (!vid || !props.projectId) return;
  itemsLoading.value = true;
  const res = await listVerificationItems(props.projectId, vid, {}, { silent: true });
  itemsLoading.value = false;
  detailItems.value = res?.ok ? res.data.items || [] : [];
  loaded.value = true;
}
async function loadCategories() {
  if (!props.projectId) return;
  const res = await listVerificationCategories(props.projectId, { silent: true });
  if (res?.ok) catList.value = res.data.items || [];
}

watch(
  () => [props.show, props.verification?.id],
  ([show]) => {
    if (!show || !props.verification?.id) return;
    foldedGroups.value = new Set();
    expandedComments.value = new Set();
    commentEditId.value = "";
    commentDraft.value = "";
    editingId.value = "";
    detailItems.value = [];
    loaded.value = false;
    loadItems();
    loadCategories();
  },
  { immediate: true }
);

function toggleGroup(name) {
  const next = new Set(foldedGroups.value);
  next.has(name) ? next.delete(name) : next.add(name);
  foldedGroups.value = next;
}
function fmtTime(iso) {
  const d = new Date(iso);
  const p = (x) => String(x).padStart(2, "0");
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

async function addItem() {
  const content = draft.value.trim();
  if (!content) return;
  const body = { content, category: draftCategory.value || "" };
  if (draftKind.value === "agent") {
    body.kind = draftKind.value;
    if (draftInstruction.value.trim()) body.instruction = draftInstruction.value.trim();
  } else if (draftKind.value === "assertion") {
    const target = assertForm.target.trim();
    const field = assertForm.field.trim();
    if (!target || !field) return toast("断言需填写目标（表名:id）与字段", "error");
    body.kind = draftKind.value;
    body.instruction = buildAssertionInstruction({ target, field, op: assertForm.op, value: assertForm.value });
  }
  const res = await createVerificationItems(props.projectId, props.verification.id, body);
  if (res?.ok) {
    detailItems.value.push(res.data);
    draft.value = "";
    draftInstruction.value = "";
    assertForm.target = "";
    assertForm.field = "";
    assertForm.value = "";
    resetDraftInputHeight();
    emit("changed");
  } else {
    toast(res?.error || "录入失败", "error");
  }
}
// IME 选词回车不当提交
function onDraftKeydown(e) {
  if (e.key !== "Enter" || e.shiftKey) return;
  if (e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  addItem();
}

// 输入框拖动上边框扩大输入面积（提交后复位）
const draftInputEl = ref(null);
let draftResizing = false;
function onInputResizeStart(e) {
  e.preventDefault();
  draftResizing = true;
  const el = draftInputEl.value;
  const startY = e.clientY;
  const startH = el.offsetHeight;
  const onMove = (ev) => {
    if (!draftResizing) return;
    const h = Math.min(240, Math.max(36, startH + (startY - ev.clientY)));
    el.style.height = h + "px";
  };
  const onUp = () => {
    draftResizing = false;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
}
function resetDraftInputHeight() {
  if (draftInputEl.value) draftInputEl.value.style.height = "";
}

// 分组头批量清空
async function askClearGroup(g) {
  if (!detailView.value) return;
  const ok = await confirmDialog({ message: `清空分组「${g.name}」下的全部 ${g.total} 条验证项？此操作不可恢复。`, confirmText: "删除" });
  if (!ok) return;
  const res = await clearVerificationGroup(props.projectId, detailView.value.id, g.name === "通用" ? "" : g.name);
  if (res?.ok) {
    toast(`已清空 ${res.data.deleted} 条`);
    loadItems();
    emit("changed");
  } else {
    toast(res?.error || "清空失败", "error");
  }
}

async function toggleItem(it) {
  const prev = it.status;
  it.status = !prev;
  const res = await toggleVerificationItem(props.projectId, it.id);
  if (res?.ok) {
    Object.assign(it, res.data);
    emit("changed");
  } else {
    it.status = prev;
    toast(res?.error || "操作失败", "error");
  }
}

function startEdit(it) {
  editingId.value = it.id;
  editDraft.value = it.content;
  editInstruction.value = it.instruction || "";
}
function cancelEdit() {
  editingId.value = "";
  editDraft.value = "";
  editInstruction.value = "";
}

// ===== 验证项评论（不通过理由/补充说明） =====
function toggleComment(id) {
  const next = new Set(expandedComments.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  expandedComments.value = next;
}
function openCommentEditor(it) {
  if (commentEditId.value === it.id) {
    cancelComment();
    return;
  }
  // 同时只保留一个编辑区
  commentEditId.value = it.id;
  commentDraft.value = it.comment || "";
}
function cancelComment() {
  commentEditId.value = "";
  commentDraft.value = "";
}
async function saveComment(it) {
  if (commentSaving.value) return;
  const text = commentDraft.value.trim();
  commentSaving.value = true;
  const res = await updateVerificationItem(props.projectId, it.id, { comment: text }, { silent: true });
  commentSaving.value = false;
  if (res?.ok) {
    Object.assign(it, res.data || {});
    it.comment = text;
    commentEditId.value = "";
    commentDraft.value = "";
    if (text) {
      const next = new Set(expandedComments.value);
      next.add(it.id);
      expandedComments.value = next;
    }
    toast(text ? "评论已保存" : "评论已清除");
    emit("changed");
  } else {
    toast(res?.error || "评论保存失败", "error");
  }
}
async function saveEdit(it) {
  const content = editDraft.value.trim();
  if (!content) return;
  const body = { content };
  if (it.kind === "agent" || it.kind === "assertion") body.instruction = editInstruction.value.trim();
  const res = await updateVerificationItem(props.projectId, it.id, body);
  if (res?.ok) {
    Object.assign(it, res.data);
    cancelEdit();
    emit("changed");
  } else {
    toast(res?.error || "保存失败", "error");
  }
}
async function askDeleteItem(it) {
  const ok = await confirmDialog({ message: `删除验证项「${it.content.slice(0, 30)}」？`, confirmText: "删除" });
  if (!ok) return;
  const res = await deleteVerificationItem(props.projectId, it.id);
  if (res?.ok) {
    detailItems.value = detailItems.value.filter((x) => x.id !== it.id);
    toast("已删除");
    emit("changed");
  } else {
    toast(res?.error || "删除失败", "error");
  }
}
</script>

<style scoped>
/* 详情弹窗内清单 */
.vd-body {
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-sizing: border-box;
  padding: 14px 16px;
}
.vd-meta {
  flex-shrink: 0;
}
.vd-info {
  border: 0.5px solid var(--border-light);
  border-radius: 6px;
  background: var(--bg);
  padding: 8px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.vd-info-row {
  display: flex;
  gap: 10px;
  font-size: 12px;
  line-height: 1.6;
}
.vd-info-label {
  flex: none;
  width: 58px;
  color: var(--text-tertiary);
}
.vd-info-value {
  flex: 1;
  min-width: 0;
  color: var(--text);
  word-break: break-word;
}
.vd-groups {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.vgroup-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  background: var(--bg-hover);
  border-radius: 5px;
  cursor: pointer;
}
.vgroup-arrow {
  display: inline-flex;
  color: var(--text-tertiary);
  transition: transform var(--duration-fast) var(--ease-out);
}
.vgroup-arrow.folded { transform: rotate(-90deg); }
.vgroup-name { font-size: 12.5px; font-weight: 500; color: var(--text); flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vgroup-count { font-size: 11px; color: var(--text-secondary); font-variant-numeric: tabular-nums; flex-shrink: 0; }
.vgroup-count-done { color: var(--status-done-text); }
.vgroup-body {
  border: 0.5px solid var(--border-light);
  border-top: none;
  border-radius: 0 0 5px 5px;
  background: var(--bg-card);
}
.vitem {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 8px 12px;
  border-bottom: 0.5px solid var(--border-light);
}
/* kind 徽标（仅 agent/assertion 显示，human 零噪音） */
.vitem-kind {
  flex: none;
  font-size: 10px;
  padding: 0 6px;
  border-radius: 3px;
  line-height: 16px;
  cursor: default;
}
.vitem-kind-agent { background: rgba(90, 140, 255, 0.12); color: #5a8cff; }
.vitem-kind-assertion { background: rgba(46, 160, 67, 0.12); color: #2ea043; }
/* 断言摘要（绿色系，对齐徽标；无效定义灰显提示） */
.vitem-assertion-summary {
  flex: none;
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
  color: #2ea043;
  background: rgba(46, 160, 67, 0.06);
  border-radius: 8px;
  padding: 1px 7px;
}
/* 指令行 / 证据行：换行后的附加行，左对齐 content（checkbox 16 + gap 10） */
.vitem-instruction,
.vitem-evidence {
  flex-basis: 100%;
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 11px;
  color: var(--text-tertiary);
  padding-left: 26px;
  margin-top: -4px;
}
.vitem-instruction {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: default;
}
.vitem-evidence-mark { flex: none; color: var(--accent); }
.vitem-evidence-summary {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.vitem-evidence-link {
  flex: none;
  color: var(--accent);
  cursor: pointer;
  border-bottom: 1px dashed var(--accent);
}
.vitem-evidence-link:hover { color: var(--accent-hover); }
.vitem-vep { font-size: 12px; }
.vitem-vep-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  color: var(--text-tertiary);
  font-size: 11px;
  margin-bottom: 6px;
}
.vitem-vep-row { margin-bottom: 4px; word-break: break-word; }
.vitem-vep-label { color: var(--text-tertiary); }
.vitem-vep code {
  font-family: var(--font-mono);
  font-size: 11px;
  background: var(--bg);
  border: 0.5px solid var(--border-light);
  border-radius: 3px;
  padding: 0 4px;
}
.vitem:last-child { border-bottom: none; }
.vitem-check {
  flex: none;
  width: 16px;
  height: 16px;
  border-radius: 4px;
  border: 1.5px solid var(--border);
  background: transparent;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  transition: all var(--duration-fast) var(--ease-out);
}
.vitem-check:hover { border-color: var(--accent); }
.vitem-check.done { background: var(--accent); border-color: var(--accent); }
.vitem-content {
  flex: 1;
  min-width: 0;
  font-size: 12.5px;
  color: var(--text);
  line-height: 1.5;
  word-break: break-word;
  white-space: pre-wrap;
}
.vitem-content.done {
  color: var(--text-tertiary);
  text-decoration: line-through;
  text-decoration-color: rgba(154, 145, 134, 0.5);
}
.vitem-note {
  flex: none;
  font-size: 10px;
  color: var(--accent-warm-hover);
  background: var(--accent-warm-subtle);
  border-radius: 8px;
  padding: 1px 7px;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.vitem-time {
  flex: none;
  font-size: 10px;
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}
.vitem-ops { flex: none; display: flex; gap: 2px; visibility: hidden; align-items: center; }
.vitem:hover .vitem-ops { visibility: visible; }
.vitem-op {
  border: none;
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
  padding: 3px 5px;
  border-radius: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.vitem-op:hover { color: var(--text); background: var(--bg-hover); }
.vitem-op-danger:hover { color: var(--status-delay-text); }
/* 验证项评论：有评论时内容行可点击展开，评论按钮常显 */
.vitem-content.has-comment {
  cursor: pointer;
  border-bottom: 1px dashed var(--border);
}
.vitem-content.has-comment:hover { color: var(--accent); }
.vitem-op-comment.has-comment {
  visibility: visible;
  color: var(--accent);
}
.vitem-op-save {
  color: var(--accent);
  font-weight: 600;
}
.vitem-comment-box {
  flex-basis: 100%;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 5px;
  background: var(--accent-subtle);
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-secondary);
  white-space: pre-wrap;
  word-break: break-word;
  box-sizing: border-box;
}
.vitem-comment-box-label {
  flex: none;
  font-size: 10px;
  font-weight: 700;
  color: var(--accent);
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--bg-card);
}
.vitem-comment-box-text { flex: 1; min-width: 0; }
.vitem-comment-edit {
  flex-basis: 100%;
  display: flex;
  flex-direction: column;
  gap: 6px;
  box-sizing: border-box;
}
.vitem-comment-input {
  width: 100%;
  box-sizing: border-box;
  padding: 6px 8px;
  border: 1px solid var(--border);
  border-radius: 5px;
  background: var(--bg-card);
  color: var(--text);
  font-size: 12px;
  line-height: 1.5;
  font-family: inherit;
  resize: vertical;
  outline: none;
}
.vitem-comment-input:focus { border-color: var(--accent); }
.vitem-comment-ops {
  display: flex;
  justify-content: flex-end;
  gap: 4px;
}
.vitem-edit {
  flex: 1;
  min-width: 0;
  border: 0.5px solid var(--border);
  border-radius: 5px;
  font-size: 12.5px;
  padding: 4px 8px;
  background: var(--bg-card);
  color: var(--text);
  outline: none;
}
.vitem-edit:focus { border-color: var(--text); }
/* agent 项录入时的指令输入框（textarea 下方） */
.vt-instruction {
  width: 100%;
  margin-top: 4px;
  font-size: 12px;
  color: var(--text);
  background: transparent;
  border: 0.5px dashed var(--border);
  border-radius: 5px;
  padding: 4px 8px;
  outline: none;
}
.vt-instruction:focus { border-color: var(--text); }
/* 断言四元组录入行：目标/字段/操作符/期望值（agent 指令行同款风格） */
.vt-assertion {
  width: 100%;
  margin-top: 4px;
  display: flex;
  align-items: center;
  gap: 6px;
}
.vt-assertion-input {
  min-width: 0;
  font-size: 12px;
  color: var(--text);
  background: transparent;
  border: 0.5px dashed var(--border);
  border-radius: 5px;
  padding: 4px 8px;
  outline: none;
  font-family: var(--font-mono, monospace);
}
.vt-assertion-input:focus { border-color: var(--text); }
.vt-assertion-target { flex: 2.2; }
.vt-assertion-field { flex: 1.4; }
.vt-assertion-op { flex: none; width: 78px; }
.vt-assertion-value { flex: 1; }
.vtab-input {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border: 1px dashed var(--border);
  border-radius: 6px;
  background: var(--bg);
}
.vtab-input input,
.vtab-input .vt-input {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  font-size: 12.5px;
  color: var(--text);
  outline: none;
  resize: none;
  font-family: inherit;
  line-height: 1.5;
}
/* 录入输入框：textarea + 顶部拖拽柄（评论面板同款：贴顶热区 + 横条提示） */
.vt-input {
  display: block;
  width: 100%;
  min-height: 36px;
  max-height: 320px;
  padding: 7px 2px;
  box-sizing: border-box;
}
/* 录入区容器：纵向堆叠（textarea 在上，指令/断言行在下） */
.vt-input-wrap {
  flex: 1;
  min-width: 0;
  position: relative;
  display: block;
}
.vt-input-resize {
  position: absolute;
  left: 0;
  right: 0;
  top: -3px;
  height: 6px;
  cursor: ns-resize;
  z-index: 2;
}
.vt-input-resize::after {
  content: "";
  position: absolute;
  left: 50%;
  top: 50%;
  width: 24px;
  height: 2px;
  transform: translate(-50%, -50%);
  border-radius: 1px;
  background: var(--text-tertiary);
}
.vt-input-resize:hover::after { background: var(--text); }
.vtab-empty {
  text-align: center;
  color: var(--text-tertiary);
  font-size: 12px;
  padding: 16px 0;
}
/* 分组头清空按钮：常显，hover 变红 */
.vgroup-clear {
  border: none;
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
  padding: 2px;
  border-radius: 4px;
  visibility: visible;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.vgroup-clear:hover { color: var(--danger); background: var(--bg-card); }
</style>
