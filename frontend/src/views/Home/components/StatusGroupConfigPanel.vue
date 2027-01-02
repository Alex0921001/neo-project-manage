<template>
  <!-- 状态分组配置（原项目列表右上角齿轮弹窗，现内嵌到设置页「界面」） -->
  <div class="sgp-body">
    <div class="sgp-tip">拖动右侧手柄调整顺序，开关控制显隐，改动立即生效并自动保存。排序方式全部分组共用，改一处其余同步变化。</div>

    <draggable
      v-model="local.order"
      item-key="name"
      handle=".sgp-drag"
      ghost-class="sgp-ghost"
      :animation="150"
      :force-fallback="true"
      fallback-on-body
      fallback-tolerance="8"
      class="sgp-list"
      @end="commit"
    >
      <template #item="{ element: name, index: idx }">
        <div class="sgp-row">
          <span class="sgp-drag" title="拖动排序">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="9" cy="6" r="1.6" />
              <circle cx="15" cy="6" r="1.6" />
              <circle cx="9" cy="12" r="1.6" />
              <circle cx="15" cy="12" r="1.6" />
              <circle cx="9" cy="18" r="1.6" />
              <circle cx="15" cy="18" r="1.6" />
            </svg>
          </span>

          <span class="sgp-idx">{{ idx + 1 }}</span>

          <div class="sgp-name">{{ name }}</div>

          <AppSwitch :model-value="local.visible[name]" @update:model-value="(v) => setVisible(name, v)" />

          <select
            class="sgp-select"
            :value="local.limit[name]"
            :disabled="!local.visible[name]"
            @change="setLimit(name, $event)"
          >
            <option :value="5">5</option>
            <option :value="10">10</option>
            <option :value="15">15</option>
            <option :value="20">20</option>
            <option value="all">全部</option>
          </select>

          <!-- 排序方式：所有行绑定同一份 local.sort，改一行其余行同步（纵向锁定） -->
          <select
            class="sgp-select sgp-sort"
            :value="local.sort"
            :disabled="!local.visible[name]"
            @change="setSort"
          >
            <option v-for="o in SORT_OPTIONS" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </div>
      </template>
    </draggable>

    <div class="sgp-footer">
      <button type="button" class="sgp-btn" @click="resetDefault">恢复默认</button>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from "vue";
import draggable from "vuedraggable";
import AppSwitch from "../../../components/AppSwitch.vue";
import { getStatusGroups, updateStatusGroups } from "../../../api/modules/statusGroup.js";
import { PROJECT_SORT_OPTIONS, DEFAULT_PROJECT_SORT, isProjectSort } from "../../../utils/projectSort.js";

const SORT_OPTIONS = PROJECT_SORT_OPTIONS;

/** 分组键固定 7 个：已延期不占键，随「待开始」组展示与计数 */
const GROUP_NAMES = ["预开始", "待开始", "进行中", "预结束", "已完成", "已取消", "已归档"];
const ARCHIVED = "已归档";

function buildDefault() {
  const visible = {};
  const limit = {};
  for (const k of GROUP_NAMES) {
    visible[k] = k !== ARCHIVED;
    limit[k] = k === ARCHIVED ? 5 : "all";
  }
  return { order: [...GROUP_NAMES], visible, limit, sort: DEFAULT_PROJECT_SORT };
}

function normalize(cfg) {
  const def = buildDefault();
  if (!cfg || typeof cfg !== "object") return def;
  const seen = new Set();
  const order = [];
  if (Array.isArray(cfg.order)) {
    for (const k of cfg.order) {
      if (GROUP_NAMES.includes(k) && !seen.has(k)) {
        seen.add(k);
        order.push(k);
      }
    }
  }
  for (const k of GROUP_NAMES) if (!seen.has(k)) order.push(k);

  const visible = {};
  const limit = {};
  for (const k of GROUP_NAMES) {
    visible[k] = typeof cfg.visible?.[k] === "boolean" ? cfg.visible[k] : def.visible[k];
    const l = cfg.limit?.[k];
    limit[k] = l === "all" || [5, 10, 15, 20].includes(l) ? l : def.limit[k];
  }
  // 排序全局一份：非法/缺失回落默认排序
  const sort = isProjectSort(cfg.sort) ? cfg.sort : DEFAULT_PROJECT_SORT;
  return { order, visible, limit, sort };
}

const local = ref(buildDefault());

async function loadConfig() {
  const res = await getStatusGroups({ _t: Date.now() });
  if (res && res.ok && res.data?.config) local.value = normalize(res.data.config);
}

/** 提交配置：本地已生效（v-model 已更新），静默写后台；失败重试一次，不弹提示 */
async function commit() {
  const payload = {
    order: [...local.value.order],
    visible: { ...local.value.visible },
    limit: { ...local.value.limit },
    sort: local.value.sort,
  };
  const res = await updateStatusGroups(payload);
  if (!res || !res.ok) await updateStatusGroups(payload);
}

function setVisible(name, visible) {
  local.value.visible[name] = !!visible;
  commit();
}

function setLimit(name, event) {
  const raw = event.target.value;
  local.value.limit[name] = raw === "all" ? "all" : Number(raw);
  commit();
}

/** 排序方式：一行改变，所有分组行同步（均绑定 local.sort） */
function setSort(event) {
  const v = event.target.value;
  local.value.sort = isProjectSort(v) ? v : DEFAULT_PROJECT_SORT;
  commit();
}

function resetDefault() {
  local.value = buildDefault();
  commit();
}

onMounted(loadConfig);
</script>

<style scoped>
.sgp-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.sgp-tip {
  font-size: 12px;
  color: var(--text-secondary);
  line-height: 1.6;
}

.sgp-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 340px;
  overflow-y: auto;
  margin: 0 -6px;
  padding: 0 6px;
}

.sgp-row {
  display: grid;
  grid-template-columns: 24px 18px 1fr 44px 84px 132px;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  border-radius: 10px;
  transition: background 0.15s var(--ease-out, ease);
}

.sgp-row:hover {
  background: var(--bg-hover, oklch(0 0 0 / 0.035));
}

/* 拖动后原位置的占位块 */
.sgp-ghost {
  opacity: 0.4;
}

.sgp-drag {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  color: var(--text-tertiary);
  cursor: grab;
  transition: color 0.15s var(--ease-out, ease);
}

.sgp-drag:hover {
  color: var(--text-secondary);
}

.sgp-drag:active {
  cursor: grabbing;
}

.sgp-idx {
  width: 18px;
  text-align: center;
  font-size: 11px;
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}

.sgp-name {
  font-size: 13px;
  font-weight: 500;
  color: var(--text);
  user-select: none;
}

.sgp-select {
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: transparent;
  color: var(--text);
  font-size: 12px;
  cursor: pointer;
}

.sgp-select:disabled {
  opacity: 0.4;
  cursor: default;
}

.sgp-footer {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  padding-top: 10px;
  border-top: 1px solid var(--border);
}

.sgp-btn {
  height: 30px;
  padding: 0 14px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: transparent;
  color: var(--text);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  transition: all 0.15s var(--ease-out, ease);
}

.sgp-btn:hover {
  border-color: var(--text-secondary);
}
</style>
