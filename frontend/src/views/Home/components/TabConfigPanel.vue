<template>
  <!-- Tab 设置（原项目详情右键弹窗，现内嵌到设置页「界面」，只保留全局配置，改动立即生效） -->
  <div class="tcp-body">
    <div class="tcp-tip">拖动右侧手柄调整顺序，开关控制显隐，改动立即生效并自动保存；至少保留 1 个可见 Tab。</div>

    <draggable
      v-model="draft.order"
      item-key="key"
      handle=".tcp-drag"
      ghost-class="tcp-ghost"
      :animation="150"
      :force-fallback="true"
      fallback-on-body
      fallback-tolerance="8"
      class="tcp-list"
      @end="commit"
    >
      <template #item="{ element: key, index: idx }">
        <div class="tcp-row" :class="{ 'tcp-row-hidden': draft.hidden.includes(key) }">
          <span class="tcp-drag" title="拖动排序">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="5" r="1.6"/><circle cx="15" cy="5" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="19" r="1.6"/><circle cx="15" cy="19" r="1.6"/></svg>
          </span>
          <span class="tcp-idx">{{ idx + 1 }}</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" v-html="tabSvg(key)"></svg>
          <span class="tcp-name">{{ tabLabel(key) }}</span>
          <AppSwitch :model-value="!draft.hidden.includes(key)" @update:model-value="(v) => setVisible(key, v)" />
        </div>
      </template>
    </draggable>

    <div class="tcp-footer">
      <button type="button" class="tcp-btn" @click="resetDefault">恢复默认</button>
    </div>
  </div>
</template>

<script setup>
import { ref } from "vue";
import draggable from "vuedraggable";
import AppSwitch from "../../../components/AppSwitch.vue";
import { toast } from "../../../toast.js";
import {
  DEFAULT_TAB_ORDER,
  normalizeTabConfig,
  readTabConfig,
  saveTabConfig,
  tabLabel,
  tabSvg,
} from "../../../utils/tabConfig.js";

const draft = ref(readTabConfig());

/** 立即生效：规整后写入全局配置并广播，不弹成功提示 */
function commit() {
  const cfg = normalizeTabConfig(draft.value);
  const visible = cfg.order.filter((k) => !cfg.hidden.includes(k));
  if (!visible.length) {
    toast("至少保留 1 个可见 tab", "error");
    // 回退到上次已保存的配置，避免全部隐藏
    draft.value = readTabConfig();
    return;
  }
  const saved = saveTabConfig(cfg);
  draft.value = { order: [...saved.order], hidden: [...saved.hidden] };
}

function resetDefault() {
  draft.value = { order: [...DEFAULT_TAB_ORDER], hidden: [] };
  commit();
}

function setVisible(key, visible) {
  const hidden = new Set(draft.value.hidden);
  if (visible) hidden.delete(key);
  else hidden.add(key);
  const next = [...hidden];
  // 不允许隐藏最后一个可见 tab
  const remain = draft.value.order.filter((k) => !next.includes(k));
  if (!remain.length) {
    toast("至少保留 1 个可见 tab", "error");
    return;
  }
  draft.value.hidden = next;
  commit();
}
</script>

<style scoped>
.tcp-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.tcp-tip {
  font-size: 12px;
  color: var(--text-secondary);
  line-height: 1.6;
}
.tcp-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 340px;
  overflow-y: auto;
}
.tcp-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 10px;
  border-radius: 10px;
  font-size: 13px;
  color: var(--text);
  transition: background 0.15s var(--ease-out, ease);
}
.tcp-row:hover {
  background: var(--bg-hover);
}
.tcp-row-hidden {
  opacity: 0.55;
  background: var(--bg-hover);
}
.tcp-row-hidden .tcp-name {
  text-decoration: line-through;
}
.tcp-idx {
  width: 18px;
  text-align: center;
  font-size: 11px;
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}
.tcp-name {
  flex: 1;
}
.tcp-drag {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-tertiary);
  cursor: grab;
  padding: 2px;
  border-radius: 4px;
  transition: color var(--duration-fast) var(--ease-out), background var(--duration-fast) var(--ease-out);
}
.tcp-drag:hover {
  color: var(--text-secondary);
  background: var(--bg-hover);
}
.tcp-drag:active {
  cursor: grabbing;
}
.tcp-ghost {
  opacity: 0.4;
  background: var(--bg-hover);
}
.tcp-footer {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--border);
}
.tcp-btn {
  padding: 7px 14px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  transition: all var(--duration-fast) var(--ease-out);
}
.tcp-btn:hover {
  color: var(--text);
  background: var(--bg-hover);
}
</style>
