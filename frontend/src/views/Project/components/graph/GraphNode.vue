<template>
  <div class="gn" :class="[`gn-${data.kind}`, { 'is-done': data.done, 'is-pending': data.pendingAnnotationCount > 0 }]">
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
      <button class="gn-cat" :class="{ collapsed: data.collapsed }" :style="{ '--tone': data.color }" :title="data.collapsed ? '点击展开' : '点击收起'" @click.stop="$emit('toggle', data)">
        <span class="gn-cat-icon" v-html="data.svg"></span>
        <span class="gn-name">{{ data.label }}</span>
        <span class="gn-count">{{ data.count }}</span>
        <span class="gn-caret">{{ data.collapsed ? '+' : '−' }}</span>
      </button>
    </template>

    <!-- 任务节点：名称 + 纯文本描述 + 批注标记 -->
    <template v-else-if="data.kind === 'task'">
      <div class="gn-row">
        <span v-if="data.isMilestone" class="gn-flag" title="里程碑">⚑</span>
        <span class="gn-name" :title="data.name">{{ data.name }}</span>
        <button
          v-if="data.annotationCount > 0"
          class="gn-anno"
          :class="{ 'gn-anno-pending': data.pendingAnnotationCount > 0 }"
          :title="`${data.annotationCount} 条批注，${data.pendingAnnotationCount} 条待确认，点击查看`"
          @click.stop="$emit('annotation', data)"
        >
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
          {{ data.annotationCount }}
        </button>
      </div>
      <div v-if="data.description" class="gn-desc" :title="data.description">{{ data.description }}</div>
    </template>

    <!-- 需求：点击名称看详情 -->
    <template v-else-if="data.kind === 'requirement'">
      <div class="gn-row gn-clickable" title="点击查看需求详情" @click.stop="$emit('open', data)">
        <span class="gn-name">{{ data.name }}</span>
        <span class="gn-state">{{ data.status }}</span>
      </div>
    </template>

    <!-- 方案：点击名称看详情 -->
    <template v-else-if="data.kind === 'plan'">
      <div class="gn-row gn-clickable" title="点击查看方案详情" @click.stop="$emit('open', data)">
        <span class="gn-name">{{ data.title }}</span>
        <span class="gn-state">{{ data.status }}</span>
      </div>
    </template>

    <!-- 文件：双击用默认程序打开 -->
    <template v-else-if="data.kind === 'file'">
      <div class="gn-row gn-clickable" title="双击用默认程序打开" @dblclick.stop="$emit('open-file', data)">
        <svg class="gn-file-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
        <span class="gn-name" :title="data.name">{{ data.name }}</span>
        <span v-if="data.ext" class="gn-state">{{ data.ext }}</span>
      </div>
    </template>

    <!-- 验证：点击看详情弹窗 -->
    <template v-else-if="data.kind === 'verification'">
      <div class="gn-row gn-clickable" title="点击查看验证详情" @click.stop="$emit('open', data)">
        <span class="gn-name">{{ data.name }}</span>
        <span class="gn-state">{{ data.progress.done }}/{{ data.progress.total }}</span>
      </div>
    </template>

    <!-- 备注：小卡片展示全部内容 -->
    <template v-else-if="data.kind === 'note'">
      <div class="gn-note-content rich-view" v-html="data.contentHtml"></div>
    </template>
  </div>
</template>

<script setup>
import { Handle, Position } from "@vue-flow/core";

defineProps({
  data: { type: Object, required: true },
});
defineEmits(["toggle", "annotation", "open", "open-file"]);
</script>

<style scoped>
.gn {
  box-sizing: border-box;
  width: 100%;
  font-family: inherit;
  color: var(--text, #1f2937);
  background: var(--bg-card, #fff);
  border: 1px solid var(--border-light, #e5e7eb);
  border-radius: 10px;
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
  border-radius: 12px;
}
.gn-root-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #fbbf24;
  flex-shrink: 0;
}
.gn-project .gn-name { font-weight: 700; font-size: 14px; }
.gn-project .gn-state { color: #cbd5e1; font-size: 11px; }

/* 分类分支 */
.gn-cat {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--tone) 45%, transparent);
  border-left: 4px solid var(--tone);
  border-radius: 10px;
  background: color-mix(in srgb, var(--tone) 10%, #fff);
  cursor: pointer;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  color: #1f2937;
  text-align: left;
}
.gn-cat:hover { background: color-mix(in srgb, var(--tone) 18%, #fff); }
.gn-cat.collapsed { opacity: 0.75; }
.gn-cat-icon {
  display: inline-flex;
  width: 16px;
  height: 16px;
  color: var(--tone);
  flex-shrink: 0;
}
.gn-cat-icon :deep(svg) { width: 16px; height: 16px; }
.gn-cat .gn-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gn-count {
  padding: 1px 7px;
  border-radius: 9px;
  background: color-mix(in srgb, var(--tone) 20%, #fff);
  color: var(--tone);
  font-size: 11px;
  font-weight: 700;
}
.gn-caret { color: var(--tone); font-size: 13px; font-weight: 700; width: 12px; text-align: center; }

/* 通用行 */
.gn-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.gn-clickable { cursor: pointer; }
.gn-clickable:hover .gn-name { text-decoration: underline; }
.gn-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 500;
}
.gn-state {
  flex-shrink: 0;
  font-size: 10.5px;
  color: var(--text-tertiary, #6b7280);
  background: var(--bg-hover, #f3f4f6);
  padding: 1px 6px;
  border-radius: 8px;
  white-space: nowrap;
}

/* 任务 */
.gn-task {
  padding: 8px 10px;
  border-left: 4px solid #2563eb;
}
.gn-task.is-done {
  background: #f3f4f6;
  border-color: #e5e7eb;
  border-left-color: #9ca3af;
  box-shadow: none;
}
.gn-task.is-done .gn-name { color: #6b7280; text-decoration: line-through; }
.gn-task.is-done .gn-desc { color: #9ca3af; }
.gn-desc {
  margin-top: 4px;
  font-size: 11px;
  line-height: 1.5;
  color: var(--text-tertiary, #6b7280);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.gn-flag { color: #e5484d; font-size: 11px; }
.gn-anno {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
  padding: 1px 6px;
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

/* 需求 / 方案 / 文件 / 验证 */
.gn-requirement { padding: 7px 10px; border-left: 4px solid #7c3aed; }
.gn-plan { padding: 7px 10px; border-left: 4px solid #d97706; }
.gn-file { padding: 7px 10px; border-left: 4px solid #475569; }
.gn-verification { padding: 7px 10px; border-left: 4px solid #059669; }
.gn-file-icon { color: #475569; flex-shrink: 0; }

/* 备注卡片：完整内容、不定高 */
.gn-note {
  padding: 10px 12px;
  border-left: 4px solid #ca8a04;
  background: #fffdf5;
}
.gn-note-content {
  font-size: 12px;
  line-height: 1.6;
  word-break: break-word;
  white-space: normal;
}
.gn-note-content :deep(img) { max-width: 100%; height: auto; }
</style>
