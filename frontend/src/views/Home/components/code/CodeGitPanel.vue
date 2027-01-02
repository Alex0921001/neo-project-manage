<template>
  <!-- Git 列：仅 git 仓库显示（提交时间轴 + 拉取 + 提交 / 推送） -->
  <aside v-if="isGit" class="cgr">
    <div class="cgr-head">
      <span class="cgr-title">Git 提交</span>
      <!-- 切换分支（可搜索）；有未提交文件时后端阻断 -->
      <el-select
        class="cgr-branch"
        size="small"
        filterable
        :model-value="currentBranch"
        :loading="branchesLoading"
        :disabled="switching || !branches.length"
        placeholder="切换分支"
        @change="onPickBranch"
      >
        <el-option v-for="b in branches" :key="b" :label="b" :value="b" />
      </el-select>
    </div>

    <div class="cgr-scroll">
      <div v-if="gitState.error" class="cgr-error">{{ gitState.error }}</div>
      <div v-else-if="!gitState.commits.length" class="cgr-empty">暂无提交记录</div>
      <div v-else class="cgr-timeline">
        <div
          v-for="(c, i) in gitState.commits"
          :key="c.hash"
          class="cgr-item"
          :class="{ last: i === gitState.commits.length - 1 }"
        >
          <div class="cgr-axis">
            <span class="cgr-dot" :class="{ head: i === 0 }"></span>
            <span v-if="i !== gitState.commits.length - 1" class="cgr-line"></span>
          </div>
          <div class="cgr-entry" :title="c.hash">
            <div class="cgr-subject">{{ c.subject }}</div>
            <div class="cgr-meta">
              <span class="cgr-hash">{{ c.shortHash }}</span>
              <span class="cgr-author">{{ c.author }}</span>
              <span class="cgr-date">{{ fmtGitDate(c.date) }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="cgr-commit">
      <textarea
        v-model="commitMsg"
        class="cgr-commit-input"
        rows="5"
        placeholder="提交信息；提交所有文件"
      ></textarea>
      <div class="cgr-commit-ops">
        <span class="cgr-commit-tip">提交当前所有未提交的内容</span>
        <div class="cgr-commit-btns">
          <button type="button" class="cgr-btn" :disabled="busy" @click="pull">
            {{ pulling ? "拉取中…" : "拉取" }}
          </button>
          <button type="button" class="cgr-btn cgr-btn-primary" :disabled="busy" @click="submitCommit">
            {{ committing ? "提交中…" : "提交" }}
          </button>
          <button type="button" class="cgr-btn" :disabled="busy" @click="push">
            {{ pushing ? "推送中…" : "推送" }}
          </button>
        </div>
      </div>
    </div>
  </aside>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { toast } from "../../../../toast.js";
import {
  getCodeGitLog,
  commitCodeRepo,
  pullCodeRepo,
  pushCodeRepo,
  getCodeGitBranches,
  switchCodeBranch,
} from "../../../../api/modules/code.js";

const props = defineProps({
  repo: { type: Object, required: true },
  // 外部（右上角刷新）变化时重新拉取提交树
  refreshKey: { type: Number, default: 0 },
});

const isGit = ref(false);
const gitState = ref({ isGit: false, commits: [], error: "" });
const gitLoading = ref(false);
const commitMsg = ref("");
const committing = ref(false);
const pulling = ref(false);
const pushing = ref(false);
// 分支切换
const branches = ref([]);
const currentBranch = ref("");
const branchesLoading = ref(false);
const switching = ref(false);
const busy = computed(() => committing.value || pulling.value || pushing.value);

async function loadBranches() {
  branchesLoading.value = true;
  try {
    const res = await getCodeGitBranches(props.repo.id, { silent: true });
    if (res?.ok && res.data) {
      currentBranch.value = res.data.current || "";
      branches.value = res.data.branches || [];
    } else {
      currentBranch.value = "";
      branches.value = [];
    }
  } finally {
    branchesLoading.value = false;
  }
}

/** 切换分支：未提交文件由后端阻断，失败时下拉仍显示原分支 */
async function onPickBranch(name) {
  if (!name || name === currentBranch.value || switching.value) return;
  switching.value = true;
  try {
    const res = await switchCodeBranch(props.repo.id, name, { silent: true });
    if (res?.ok) {
      currentBranch.value = name;
      toast(`已切换到分支 ${name}`);
      loadGit();
    } else {
      toast(res?.error || "切换分支失败", "error");
    }
  } finally {
    switching.value = false;
  }
}

async function loadGit() {
  gitLoading.value = true;
  try {
    const res = await getCodeGitLog(props.repo.id, { silent: true });
    if (res?.ok && res.data) {
      gitState.value = { isGit: !!res.data.isGit, commits: res.data.commits || [], error: res.data.error || "" };
    } else {
      gitState.value = { isGit: false, commits: [], error: res?.error || "" };
    }
    isGit.value = !!gitState.value.isGit;
  } finally {
    gitLoading.value = false;
  }
}

async function submitCommit() {
  if (committing.value || busy.value) return;
  const message = commitMsg.value.trim();
  if (!message) {
    toast("请填写提交信息", "error");
    return;
  }
  committing.value = true;
  try {
    const res = await commitCodeRepo(props.repo.id, message, { silent: true });
    if (res?.ok) {
      toast("已提交");
      commitMsg.value = "";
      loadGit();
    } else {
      toast(res?.error || "提交失败", "error");
    }
  } finally {
    committing.value = false;
  }
}

/** 拉取：git pull，成功后重新读取提交树 */
async function pull() {
  if (pulling.value || busy.value) return;
  pulling.value = true;
  try {
    const res = await pullCodeRepo(props.repo.id, { silent: true });
    if (res?.ok) {
      toast("已拉取");
      loadGit();
    } else {
      toast(res?.error || "拉取失败", "error");
    }
  } finally {
    pulling.value = false;
  }
}

/** 推送：git push */
async function push() {
  if (pushing.value || busy.value) return;
  pushing.value = true;
  try {
    const res = await pushCodeRepo(props.repo.id, { silent: true });
    if (res?.ok) {
      toast("已推送");
      loadGit();
    } else {
      toast(res?.error || "推送失败", "error");
    }
  } finally {
    pushing.value = false;
  }
}

watch(
  () => [props.repo?.id, props.refreshKey],
  ([id]) => {
    if (!id) return;
    isGit.value = false;
    gitState.value = { isGit: false, commits: [], error: "" };
    branches.value = [];
    currentBranch.value = "";
    commitMsg.value = "";
    loadGit();
    loadBranches();
  },
  { immediate: true }
);

function fmtGitDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso).slice(0, 10);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
</script>

<style scoped>
.cgr {
  flex: 0 0 340px;
  width: 340px;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  background: var(--bg-card);
  overflow: hidden;
}
.cgr-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--border-light);
}
.cgr-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--text);
}
.cgr-branch {
  width: 150px;
}
.cgr-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 10px 14px;
}
.cgr-error {
  padding: 6px 8px;
  border-radius: 6px;
  background: var(--bg-hover);
  font-size: 11.5px;
  color: var(--status-delay-text, #b45309);
  word-break: break-all;
}
.cgr-empty {
  padding: 30px 0;
  text-align: center;
  font-size: 12px;
  color: var(--text-tertiary);
}

/* 时间轴：左轴点 + 竖线，右提交信息 */
.cgr-timeline {
  display: flex;
  flex-direction: column;
}
.cgr-item {
  display: flex;
  gap: 10px;
  min-height: 52px;
}
.cgr-axis {
  position: relative;
  width: 12px;
  flex-shrink: 0;
  display: flex;
  justify-content: center;
  padding-top: 5px;
}
.cgr-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--border);
  box-shadow: 0 0 0 3px var(--bg-card);
  z-index: 1;
  flex-shrink: 0;
}
.cgr-dot.head {
  background: var(--accent);
}
.cgr-line {
  position: absolute;
  top: 15px;
  bottom: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 1px;
  background: var(--border-light);
}
.cgr-entry {
  flex: 1;
  min-width: 0;
  padding-bottom: 14px;
}
.cgr-subject {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text);
  line-height: 1.5;
  word-break: break-word;
}
.cgr-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
  margin-top: 3px;
  font-size: 11px;
  color: var(--text-tertiary);
}
.cgr-hash {
  font-family: Consolas, "Courier New", monospace;
  padding: 0 4px;
  border-radius: 3px;
  background: var(--bg-hover);
  color: var(--text-secondary);
}
.cgr-author {
  max-width: 110px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cgr-date {
  font-variant-numeric: tabular-nums;
}

/* 提交区 */
.cgr-commit {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 14px 14px;
  border-top: 1px solid var(--border-light);
}
.cgr-commit-input {
  width: 100%;
  min-height: 112px;
  box-sizing: border-box;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg-card);
  color: var(--text);
  font-size: 12.5px;
  font-family: inherit;
  line-height: 1.5;
  resize: vertical;
  outline: none;
}
.cgr-commit-input:focus {
  border-color: var(--accent);
}
.cgr-commit-ops {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.cgr-commit-tip {
  font-size: 11px;
  color: var(--text-tertiary);
}
.cgr-commit-btns {
  flex: none;
  display: inline-flex;
  gap: 6px;
}
.cgr-btn {
  flex: none;
  height: 28px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: transparent;
  color: var(--text);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
}
.cgr-btn:hover:not(:disabled) {
  border-color: var(--text-secondary);
}
.cgr-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.cgr-btn-primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.cgr-btn-primary:hover:not(:disabled) {
  filter: brightness(1.06);
}
</style>
