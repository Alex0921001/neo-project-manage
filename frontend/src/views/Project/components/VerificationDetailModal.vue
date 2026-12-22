<template>
  <FloatPanel
    v-model="visible"
    :title="verification?.name || '验证详情'"
    :default-width="680"
    :default-height="520"
    :min-width="360"
    :min-height="320"
    @close="close"
  >
    <div class="vdm-body">
      <div class="vdm-meta">
        <div class="vdm-row" v-if="planNames.length">
          <span class="vdm-label">关联方案</span>
          <span class="vdm-value">{{ planNames.map((x) => x.name).join("、") }}</span>
        </div>
        <div class="vdm-row" v-if="taskNames.length">
          <span class="vdm-label">关联任务</span>
          <span class="vdm-value">{{ taskNames.map((x) => x.name).join("、") }}</span>
        </div>
        <div class="vdm-row">
          <span class="vdm-label">备注</span>
          <span class="vdm-value">{{ verification?.note || "—" }}</span>
        </div>
        <div class="vdm-row">
          <span class="vdm-label">进度</span>
          <span class="vdm-value vdm-progress">{{ progress.done }}/{{ progress.total }}</span>
        </div>
      </div>

      <div v-if="loading" class="vdm-empty">加载中…</div>
      <div v-else-if="!groups.length" class="vdm-empty">该验证卡还没有验证项</div>
      <div v-else class="vdm-groups">
        <div v-for="g in groups" :key="g.name" class="vdm-group">
          <div class="vdm-group-head">
            <span class="vdm-group-name">{{ g.name }}</span>
            <span class="vdm-group-count" :class="{ done: g.done === g.total && g.total > 0 }">{{ g.done }}/{{ g.total }}</span>
          </div>
          <div v-for="it in g.items" :key="it.id" class="vdm-item">
            <span class="vdm-check" :class="{ done: it.status }">
              <svg v-if="it.status" width="10" height="10" viewBox="0 0 12 12"><path d="M2.5 6.2 L5 8.8 L9.5 3.5" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </span>
            <span class="vdm-item-main">
              <span v-if="it.kind && it.kind !== 'human'" class="vdm-kind" :class="it.kind === 'agent' ? 'vdm-kind-agent' : 'vdm-kind-assertion'">{{ it.kind === "agent" ? "⚙ Agent" : "⌘ 断言" }}</span>
              <span class="vdm-item-content" :class="{ done: it.status }">{{ it.content }}</span>
              <span v-if="it.note" class="vdm-item-note">备注：{{ it.note }}</span>
              <span v-if="it.instruction" class="vdm-item-instruction" :title="it.instruction">▸ 指令：{{ it.instruction }}</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  </FloatPanel>
</template>

<script setup>
import { ref, computed, watch } from "vue";
import FloatPanel from "../../../components/FloatPanel.vue";
import { listVerificationItems } from "../../../api/modules/verification.js";

const props = defineProps({
  show: { type: Boolean, default: false },
  projectId: { type: String, default: "" },
  verification: { type: Object, default: null },
});
const emit = defineEmits(["update:show", "close"]);

const visible = computed({
  get: () => props.show,
  set: (v) => emit("update:show", v),
});
function close() {
  emit("close");
  emit("update:show", false);
}

const loading = ref(false);
const items = ref([]);
const planNames = computed(() => props.verification?.planNames || []);
const taskNames = computed(() => props.verification?.taskNames || []);
const progress = computed(() => props.verification?.progress || { done: 0, total: 0 });

const groups = computed(() => {
  const map = new Map();
  for (const it of items.value) {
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
  if (!vid || !props.projectId) { items.value = []; return; }
  loading.value = true;
  const res = await listVerificationItems(props.projectId, vid, {}, { silent: true });
  loading.value = false;
  items.value = res?.ok ? res.data?.items || [] : [];
}

watch(
  () => [props.show, props.verification?.id],
  ([show]) => { if (show) loadItems(); },
  { immediate: true }
);
</script>

<style scoped>
.vdm-body { padding: 14px 16px 20px; display: flex; flex-direction: column; gap: 14px; }
.vdm-meta { display: flex; flex-direction: column; gap: 6px; padding-bottom: 12px; border-bottom: 1px solid var(--border-light, #e5e7eb); }
.vdm-row { display: flex; gap: 10px; font-size: 12.5px; line-height: 1.6; }
.vdm-label { width: 64px; flex-shrink: 0; color: var(--text-tertiary, #6b7280); }
.vdm-value { flex: 1; min-width: 0; color: var(--text, #1f2937); word-break: break-word; }
.vdm-progress { font-weight: 700; color: #059669; }
.vdm-empty { padding: 24px 0; text-align: center; font-size: 12.5px; color: var(--text-tertiary, #6b7280); }
.vdm-groups { display: flex; flex-direction: column; gap: 12px; }
.vdm-group { border: 1px solid var(--border-light, #e5e7eb); border-radius: 8px; overflow: hidden; }
.vdm-group-head { display: flex; align-items: center; justify-content: space-between; padding: 8px 12px; background: #f8fafc; border-bottom: 1px solid var(--border-light, #e5e7eb); }
.vdm-group-name { font-size: 12.5px; font-weight: 700; color: #1f2937; }
.vdm-group-count { font-size: 11px; font-weight: 600; color: #6b7280; }
.vdm-group-count.done { color: #059669; }
.vdm-item { display: flex; align-items: flex-start; gap: 8px; padding: 8px 12px; border-top: 1px solid #f1f5f9; }
.vdm-item:first-of-type { border-top: none; }
.vdm-check { width: 14px; height: 14px; margin-top: 2px; border-radius: 50%; border: 1.5px solid #cbd5e1; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; background: #fff; }
.vdm-check.done { background: #059669; border-color: #059669; }
.vdm-item-main { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; font-size: 12.5px; line-height: 1.6; }
.vdm-item-content { color: #1f2937; word-break: break-word; }
.vdm-item-content.done { color: #94a3b8; text-decoration: line-through; }
.vdm-item-note { font-size: 11px; color: #6b7280; }
.vdm-item-instruction { flex-basis: 100%; font-size: 11px; color: #6b7280; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; word-break: break-all; }
.vdm-kind { font-size: 10px; font-weight: 700; padding: 0 5px; border-radius: 4px; }
.vdm-kind-agent { color: #7c3aed; background: #f3e8ff; }
.vdm-kind-assertion { color: #0891b2; background: #e0f2fe; }
</style>
