<template>
  <div
    ref="rootEl"
    class="gn"
    :class="rootClass"
    :style="toneStyle"
    @click="onNodeClick"
  >
    <Handle type="target" :position="Position.Left" class="gn-handle" />
    <Handle type="source" :position="Position.Right" class="gn-handle" />

    <!-- 项目（根节点） -->
    <template v-if="data.kind === 'project'">
      <span class="gn-root-dot"></span>
      <span class="gn-name">{{ data.name }}</span>
      <span v-if="data.displayStatus" class="gn-state">{{ data.displayStatus }}</span>
    </template>

    <!-- 分类分支节点：点击收起/展开 -->
    <template v-else-if="data.kind === 'category'">
      <button class="gn-cat" :class="{ collapsed: data.collapsed }" :title="data.collapsed ? '点击展开' : '点击收起'" @click.stop="$emit('toggle', data)">
        <span class="gn-cat-icon" v-html="data.svg"></span>
        <span class="gn-cat-label">{{ data.label }}</span>
        <span class="gn-count">{{ data.count }}</span>
        <span class="gn-caret">{{ data.collapsed ? '+' : '−' }}</span>
      </button>
    </template>

    <!-- 任务节点：名称 + 描述 + 批注标记 + 子任务收起/展开 -->
    <template v-else-if="data.kind === 'task'">
      <div class="gn-row gn-row-task">
        <span class="gn-icon" v-html="icon"></span>
        <span class="gn-name" :title="data.name">
          <span v-if="data.isMilestone" class="gn-flag" title="里程碑">⚑</span>{{ data.name }}
        </span>
        <button
          v-if="data.annotationCount > 0"
          class="gn-anno"
          :class="{ 'gn-anno-pending': data.pendingAnnotationCount > 0, 'gn-anno-open': data.annotOpen }"
          :title="data.annotOpen ? '点击收起批注便利贴' : `点击展开 ${data.annotationCount} 条批注便利贴`"
          @click.stop="$emit('annotation', data)"
        >
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
          {{ data.annotationCount }}
        </button>
        <button
          v-if="data.hasChildren"
          class="gn-toggle"
          :title="data.collapsed ? '展开子任务' : '收起子任务'"
          @click.stop="$emit('toggle', data)"
        >{{ data.collapsed ? '+' : '−' }}</button>
      </div>
      <div v-if="data.description" class="gn-desc">{{ data.description }}</div>
    </template>

    <!-- 批注便利贴：颜色与批注面板一致（待确认按类型着色 / 已确认绿色），点击打开批注弹窗 -->
    <template v-else-if="data.kind === 'annotation'">
      <div class="gn-ann-body" @click.stop="$emit('open-annotation', data)">
        <div class="gn-ann-content rich-view" v-html="data.contentHtml"></div>
        <div class="gn-ann-foot">
          <span class="gn-ann-kind">{{ kindLabel(data.annotationKind) }}</span>
          <span class="gn-ann-state">{{ data.confirmed ? "已确认" : "待确认" }}</span>
        </div>
      </div>
      <div class="gn-ann-resize" title="拖动调整便利贴大小" @pointerdown.stop.prevent="startResize"></div>
      <div v-if="resizeTip" class="gn-resize-tip">{{ resizeTip }}</div>
    </template>

    <!-- 需求：点击查看详情 -->
    <template v-else-if="data.kind === 'requirement'">
      <div class="gn-row gn-clickable" title="点击查看需求详情" @click.stop="$emit('open', data)">
        <span class="gn-icon" v-html="icon"></span>
        <span class="gn-name">{{ data.name }}</span>
        <span class="gn-state">{{ data.status }}</span>
      </div>
    </template>

    <!-- 方案：点击查看详情 -->
    <template v-else-if="data.kind === 'plan'">
      <div class="gn-row gn-clickable" title="点击查看方案详情" @click.stop="$emit('open', data)">
        <span class="gn-icon" v-html="icon"></span>
        <span class="gn-name">{{ data.title }}</span>
        <span class="gn-state">{{ data.status }}</span>
      </div>
    </template>

    <!-- 验证：点击打开验证详情弹窗 -->
    <template v-else-if="data.kind === 'verification'">
      <div class="gn-row gn-clickable" title="点击查看验证详情" @click.stop="$emit('open', data)">
        <span class="gn-icon" v-html="icon"></span>
        <span class="gn-name">{{ data.name }}</span>
        <span class="gn-state">{{ data.progress.done }}/{{ data.progress.total }}</span>
      </div>
    </template>

    <!-- 文件：单击用默认程序打开 -->
    <template v-else-if="data.kind === 'file'">
      <div class="gn-row gn-clickable" title="点击用默认程序打开" @click.stop="$emit('open-file', data)">
        <span class="gn-icon" v-html="icon"></span>
        <span class="gn-name">{{ data.name }}</span>
        <span v-if="data.ext" class="gn-state">{{ data.ext }}</span>
      </div>
    </template>

    <!-- 文件夹：点击收起/展开 -->
    <template v-else-if="data.kind === 'folder'">
      <div class="gn-row gn-clickable" :title="data.collapsed ? '点击展开文件夹' : '点击收起文件夹'" @click.stop="$emit('toggle', data)">
        <span class="gn-icon" v-html="icon"></span>
        <span class="gn-name">{{ data.name }}</span>
        <span v-if="data.count > 0" class="gn-state">{{ data.count }}</span>
        <span class="gn-caret gn-caret-folder">{{ data.collapsed ? '+' : '−' }}</span>
      </div>
    </template>

    <!-- 备注：卡片展示全文 -->
    <template v-else-if="data.kind === 'note'">
      <div class="gn-note-content rich-view" v-html="data.contentHtml"></div>
    </template>
  </div>
</template>

<script setup>
import { computed, ref } from "vue";
import { Handle, Position } from "@vue-flow/core";

const props = defineProps({
  data: { type: Object, required: true },
});
const emit = defineEmits(["toggle", "annotation", "open-annotation", "resize", "open", "open-file"]);
const rootEl = ref(null);
// 任务节点：点击卡片任意处即可展开/收起子任务（与分类/文件夹节点一致，不必点到小按钮）
function onNodeClick() {
  if (props.data.kind === "task" && props.data.hasChildren) emit("toggle", props.data);
}

// 批注便利贴右下角拖拽调整尺寸（画布缩放时按比例换算逻辑像素，拖拽过程直接改 DOM，松手回写布局）
const ANN_MIN_W = 200;
const ANN_MIN_H = 90;
const ANN_MAX_W = 760;
const ANN_MAX_H = 900;
// 拖拽时实时尺寸提示（避免盲猜）
const resizeTip = ref("");
const resizing = ref(false);
function startResize(e) {
  if (props.data.kind !== "annotation") return;
  const gnEl = rootEl.value;
  if (!gnEl) return;
  const nodeEl = gnEl.closest(".vue-flow__node") || gnEl;
  const rect = gnEl.getBoundingClientRect();
  const offsetW = gnEl.offsetWidth || rect.width || 1;
  const scale = rect.width / offsetW || 1;
  const startW = rect.width / scale;
  const startH = rect.height / scale;
  const startX = e.clientX;
  const startY = e.clientY;
  let w = Math.round(startW);
  let h = Math.round(startH);

  resizing.value = true;
  resizeTip.value = `${w} × ${h}`;
  const apply = () => {
    const cw = Math.round(Math.min(ANN_MAX_W, Math.max(ANN_MIN_W, w)));
    const ch = Math.round(Math.min(ANN_MAX_H, Math.max(ANN_MIN_H, h)));
    nodeEl.style.width = `${cw}px`;
    nodeEl.style.height = `${ch}px`;
    resizeTip.value = `${cw} × ${ch}`;
  };

  const onMove = (ev) => {
    w = startW + (ev.clientX - startX) / scale;
    h = startH + (ev.clientY - startY) / scale;
    apply();
  };
  const onUp = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    gnEl.classList.remove("is-resizing");
    resizing.value = false;
    resizeTip.value = "";
    const cw = Math.round(Math.min(ANN_MAX_W, Math.max(ANN_MIN_W, w)));
    const ch = Math.round(Math.min(ANN_MAX_H, Math.max(ANN_MIN_H, h)));
    emit("resize", { id: props.data.id, w: cw, h: ch });
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
}

const ICONS = {
  task: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8.5 12.5l2.2 2.2 4.8-5"/></svg>',
  requirement: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>',
  plan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="4"/></svg>',
  verification: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3 8-8"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>',
  folder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
};
const icon = computed(() => ICONS[props.data.kind] || "");

const rootClass = computed(() => {
  const d = props.data;
  return {
    [`gn-${d.kind}`]: true,
    "is-done": d.kind === "task" && !!d.done,
    "is-clickable": ["requirement", "plan", "verification", "file", "folder"].includes(d.kind),
    "is-collapsible": d.kind === "task" && !!d.hasChildren,
    "is-plain": d.kind === "category" && d.key === "files",
    "is-resized": d.kind === "annotation" && (!!d.resized || resizing.value),
    "is-resizing": d.kind === "annotation" && resizing.value,
    [`ann-kind-${d.annotationKind || "note"}`]: d.kind === "annotation",
    "ann-confirmed": d.kind === "annotation" && !!d.confirmed,
  };
});
const toneStyle = computed(() => (props.data.kind === "category" ? { "--tone": props.data.color } : null));

const KIND_LABELS = { note: "备注", decision: "决策", risk: "风险", milestone: "节点" };
function kindLabel(k) {
  return KIND_LABELS[k] || "备注";
}
</script>

<style scoped>
.gn {
  box-sizing: border-box;
  width: 100%;
  font-family: inherit;
  color: var(--text, #1f2937);
  --tone: #64748b;
  background: color-mix(in srgb, var(--tone) 6%, #fff);
  border: 1px solid color-mix(in srgb, var(--tone) 26%, #fff);
  border-radius: 12px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
}
.gn-handle {
  opacity: 0;
  width: 1px;
  height: 1px;
  min-width: 1px;
  min-height: 1px;
  border: none;
  pointer-events: none;
}

/* 项目根节点 */
.gn-project {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 14px;
  background: #1f2937;
  border-color: #1f2937;
  color: #fff;
  border-radius: 14px;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.22);
}
.gn-root-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #fbbf24;
  flex-shrink: 0;
}
.gn-project .gn-name { font-weight: 700; font-size: 14px; line-height: 1.4; color: #fff; white-space: normal; overflow-wrap: anywhere; }
.gn-project .gn-state {
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.28);
  color: #fff;
  font-weight: 600;
}

/* 分类分支 */
.gn-category {
  background: transparent;
  border: none;
  box-shadow: none;
  border-radius: 12px;
}
.gn-cat {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--tone) 30%, #fff);
  border-radius: 12px;
  background: color-mix(in srgb, var(--tone) 12%, #fff);
  cursor: pointer;
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  color: #1f2937;
  text-align: left;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05);
}
.gn-cat:hover { background: color-mix(in srgb, var(--tone) 20%, #fff); }
.gn-cat.collapsed { opacity: 0.8; }
/* 文件分类：白底卡片（与文件夹/文件节点一致） */
.gn.is-plain .gn-cat { background: #fff; border-color: #e2e8f0; }
.gn.is-plain .gn-cat:hover { background: #f8fafc; }
.gn.is-plain .gn-count { background: #f1f5f9; }
.gn-cat-icon {
  display: inline-flex;
  width: 16px;
  height: 16px;
  color: var(--tone);
  flex-shrink: 0;
}
.gn-cat-icon :deep(svg) { width: 16px; height: 16px; }
.gn-cat-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gn-count {
  padding: 1px 7px;
  border-radius: 9px;
  background: color-mix(in srgb, var(--tone) 18%, #fff);
  color: var(--tone);
  font-size: 11px;
  font-weight: 700;
}
.gn-caret { color: var(--tone); font-size: 13px; font-weight: 700; width: 12px; text-align: center; flex-shrink: 0; }
.gn-caret-folder { margin-left: 2px; }

/* 通用行 */
.gn-row {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
  padding: 8px 12px;
}
.gn-icon {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  margin-top: 2px;
  color: var(--tone);
  display: inline-flex;
}
.gn-icon :deep(svg) { width: 14px; height: 14px; }
.gn-clickable { cursor: pointer; }
.gn-clickable:hover .gn-name { text-decoration: underline; }
.gn-requirement.is-clickable:hover,
.gn-plan.is-clickable:hover,
.gn-verification.is-clickable:hover,
.gn-file.is-clickable:hover,
.gn-folder.is-clickable:hover,
.gn-task:hover { border-color: color-mix(in srgb, var(--tone) 55%, #fff); }
.gn-name {
  flex: 1;
  min-width: 0;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.5;
  color: #1f2937;
  white-space: normal;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.gn-state {
  flex-shrink: 0;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--tone);
  background: color-mix(in srgb, var(--tone) 12%, #fff);
  border: 1px solid color-mix(in srgb, var(--tone) 22%, #fff);
  padding: 1px 6px;
  border-radius: 8px;
  white-space: nowrap;
  align-self: center;
}

/* 任务 */
.gn-task { --tone: #2563eb; padding: 8px 12px; }
.gn-task.is-collapsible { cursor: pointer; }
.gn-task:hover { border-color: #93c5fd; }
.gn-row-task { padding: 0; align-items: flex-start; }
.gn-task.is-done { --tone: #94a3b8; background: #f3f4f6; border-color: #e2e8f0; box-shadow: none; }
.gn-task.is-done .gn-name { color: #64748b; }
.gn-task.is-done .gn-desc { color: #94a3b8; }
.gn-desc {
  margin-top: 5px;
  font-size: 11.5px;
  line-height: 1.6;
  color: #6b7280;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.gn-flag { color: #e5484d; font-size: 11px; margin-right: 3px; }
.gn-anno {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
  padding: 1px 6px;
  margin-top: 1px;
  border-radius: 9px;
  border: 1px solid var(--border-light, #e5e7eb);
  background: #fff;
  color: #6b7280;
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
}
.gn-anno:hover { border-color: #2563eb; color: #2563eb; }
.gn-anno-pending { color: #b45309; border-color: #f59e0b; }
.gn-anno-open { color: #fff; border-color: #2563eb; background: #2563eb; }
.gn-anno-open.gn-anno-pending { border-color: #d97706; background: #d97706; color: #fff; }
.gn-toggle {
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  margin-top: 1px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--tone) 35%, #fff);
  background: #fff;
  color: var(--tone);
  font-size: 12px;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
  font-family: inherit;
}
.gn-toggle:hover { background: color-mix(in srgb, var(--tone) 14%, #fff); }

/* 批注便利贴：与批注面板同色（待确认按类型着色，已确认绿底） */
.gn-annotation {
  --tone: #ca8a04;
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 104px;
  padding: 0;
  border-radius: 10px;
  background: oklch(0.95 0.10 90);
  border: 1px solid rgba(202, 138, 4, 0.26);
  box-shadow: 0 2px 5px rgba(15, 23, 42, 0.10);
}
.gn-annotation.is-resized { height: 100%; min-height: 0; }
.gn-annotation.is-resizing { box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.35), 0 2px 5px rgba(15, 23, 42, 0.10); }
.gn-annotation.ann-kind-decision { --tone: #2563eb; background: oklch(0.95 0.09 255); border-color: rgba(37, 99, 235, 0.24); }
.gn-annotation.ann-kind-risk { --tone: #dc2626; background: oklch(0.95 0.09 25); border-color: rgba(220, 38, 38, 0.24); }
.gn-annotation.ann-kind-milestone { --tone: #d97706; background: oklch(0.95 0.09 75); border-color: rgba(217, 119, 6, 0.24); }
.gn-annotation.ann-confirmed { background: oklch(0.93 0.10 145); border-color: rgba(22, 163, 74, 0.28); }
.gn-ann-body { flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 9px 12px 7px; cursor: pointer; }
.gn-ann-content { flex: 1; min-height: 0; overflow: auto; font-size: 12px; line-height: 1.6; color: #374151; word-break: break-word; overflow-wrap: anywhere; }
.gn-ann-content :deep(p) { margin: 0 0 4px; }
.gn-ann-content :deep(p:last-child) { margin-bottom: 0; }
.gn-ann-content :deep(img) { max-width: 100%; height: auto; }
.gn-ann-content :deep(a) { color: #2563eb; word-break: break-all; }
.gn-ann-foot { margin-top: 6px; display: flex; align-items: center; justify-content: space-between; font-size: 10.5px; color: #6b7280; }
.gn-ann-kind { color: var(--tone); font-weight: 700; }
.gn-ann-state { color: #6b7280; }
/* 右下角尺寸拖拽把手 */
.gn-ann-resize {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 16px;
  height: 16px;
  z-index: 2;
  background: linear-gradient(135deg, transparent 0 46%, rgba(107, 114, 128, 0.55) 46% 54%, transparent 54% 66%, rgba(107, 114, 128, 0.55) 66% 74%, transparent 74%);
  border-bottom-right-radius: 9px;
}
.gn-ann-resize:hover {
  background: linear-gradient(135deg, transparent 0 46%, rgba(31, 41, 55, 0.85) 46% 54%, transparent 54% 66%, rgba(31, 41, 55, 0.85) 66% 74%, transparent 74%);
}
/* 拖拽实时尺寸提示：贴在右下角外侧 */
.gn-resize-tip {
  position: absolute;
  left: 100%;
  bottom: 0;
  margin-left: 8px;
  padding: 2px 7px;
  border-radius: 6px;
  background: #1f2937;
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  pointer-events: none;
  z-index: 5;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.25);
}

/* 需求 / 方案 / 验证 / 文件 / 文件夹 */
.gn-requirement { --tone: #7c3aed; }
.gn-plan { --tone: #d97706; }
.gn-verification { --tone: #059669; }
.gn-file { --tone: #475569; background: #fff; border-color: #e2e8f0; }
.gn-folder { --tone: #475569; background: #fff; border-color: #e2e8f0; }

/* 备注卡片：全文展示 */
.gn-note { --tone: #db2777; padding: 10px 12px; }
.gn-note-content { font-size: 12px; line-height: 1.6; color: #374151; word-break: break-word; overflow-wrap: anywhere; }
.gn-note-content :deep(p) { margin: 0 0 4px; }
.gn-note-content :deep(p:last-child) { margin-bottom: 0; }
.gn-note-content :deep(img) { max-width: 100%; height: auto; }
.gn-note-content :deep(a) { color: #2563eb; word-break: break-all; }
</style>
