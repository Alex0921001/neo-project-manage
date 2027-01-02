<template>
  <!-- 代码仓库详情列：点击卡片后右侧展示（全部字段 + 命令 + Git） -->
  <aside class="crd">
    <div class="crd-head">
      <div class="crd-title" :title="repo.alias">{{ repo.alias }}</div>
      <button class="crd-close" title="关闭" @click="$emit('close')">✕</button>
    </div>

    <div class="crd-scroll">
      <!-- 基础信息 -->
      <section class="crd-sec">
        <div class="crd-kv">
          <span class="crd-k">别名</span>
          <span class="crd-v">{{ repo.alias }}</span>
        </div>
        <div class="crd-kv">
          <span class="crd-k">路径</span>
          <span class="crd-v crd-path">{{ repo.path }}</span>
        </div>
        <div class="crd-kv">
          <span class="crd-k">项目集</span>
          <span class="crd-v">{{ repo.projectSetName || "—" }}</span>
        </div>
        <div class="crd-kv">
          <span class="crd-k">关联项目</span>
          <span class="crd-v">
            <template v-if="repo.projects?.length">
              <span v-for="p in repo.projects" :key="p.id" class="crd-chip">{{ p.name }}</span>
            </template>
            <span v-else class="crd-dash">—</span>
          </span>
        </div>
        <div class="crd-kv">
          <span class="crd-k">关联客户</span>
          <span class="crd-v">
            <template v-if="repo.customers?.length">
              <span v-for="c in repo.customers" :key="c.id" class="crd-chip">{{ c.name }}</span>
            </template>
            <span v-else class="crd-dash">—</span>
          </span>
        </div>
        <div class="crd-kv">
          <span class="crd-k">备注</span>
          <span class="crd-v">{{ repo.remark || "—" }}</span>
        </div>
        <div class="crd-kv">
          <span class="crd-k">登记时间</span>
          <span class="crd-v crd-num">{{ fmtDateTime(repo.createdAt) }}</span>
        </div>
      </section>

      <!-- 命令 -->
      <section class="crd-sec">
        <div class="crd-sec-head">
          <span class="crd-sec-title">命令</span>
          <button type="button" class="crd-btn" @click="openAddCmd">+ 添加命令</button>
        </div>

        <div v-if="!commands.length" class="crd-empty-block">还没有命令</div>
        <ul v-else class="crd-cmds">
          <li v-for="c in commands" :key="c.id" class="crd-cmd">
            <div class="crd-cmd-head">
              <span class="crd-cmd-name" :title="c.name">{{ c.name }}</span>
              <div class="crd-cmd-ops">
                <el-popover placement="bottom-end" :width="160" trigger="click">
                  <template #reference>
                    <button type="button" class="crd-btn crd-btn-plain" :disabled="runningId === c.id">
                      {{ runningId === c.id ? "执行中…" : "执行" }}
                    </button>
                  </template>
                  <div class="crd-pop">
                    <button type="button" class="crd-pop-btn" @click="runCmd(c, 'cmd')">在 cmd 中执行</button>
                    <button type="button" class="crd-pop-btn" @click="runCmd(c, 'powershell')">在 powershell 中执行</button>
                  </div>
                </el-popover>
                <button type="button" class="crd-btn crd-btn-plain" @click="openEditCmd(c)">编辑</button>
                <button type="button" class="crd-btn crd-btn-plain crd-btn-danger" @click="askDeleteCmd(c)">删除</button>
              </div>
            </div>
            <code class="crd-cmd-text" :title="c.command">{{ c.command }}</code>
            <div v-if="c.remark" class="crd-cmd-remark">{{ c.remark }}</div>
          </li>
        </ul>

        <!-- 执行输出 -->
        <div v-if="output" class="crd-out">
          <div class="crd-out-head">
            <span class="crd-out-title">{{ output.name }} · {{ output.shell }}</span>
            <span class="crd-out-meta">exit {{ output.exitCode }} · {{ output.durationMs }}ms{{ output.timedOut ? " · 超时" : "" }}</span>
            <button type="button" class="crd-btn crd-btn-plain" @click="output = null">清空</button>
          </div>
          <pre class="crd-out-body">{{ output.output || "（无输出）" }}</pre>
        </div>
      </section>

      <!-- Git（仅 git 仓库显示） -->
      <section v-if="gitState.isGit" class="crd-sec">
        <div class="crd-sec-head">
          <span class="crd-sec-title">Git 提交</span>
          <button type="button" class="crd-btn crd-btn-plain" :disabled="gitLoading" @click="loadGit">刷新</button>
        </div>

        <div v-if="gitState.error" class="crd-error">{{ gitState.error }}</div>
        <div v-else-if="!gitState.commits.length" class="crd-empty-block">暂无提交记录</div>
        <ul v-else class="crd-git-list">
          <li v-for="c in gitState.commits" :key="c.hash" class="crd-git-item" :title="c.hash">
            <span class="crd-git-hash">{{ c.shortHash }}</span>
            <span class="crd-git-subject">{{ c.subject }}</span>
            <span class="crd-git-meta">{{ c.author }} · {{ fmtGitDate(c.date) }}</span>
          </li>
        </ul>

        <div class="crd-commit">
          <textarea
            v-model="commitMsg"
            class="crd-commit-input"
            rows="5"
            placeholder="提交信息（commit message）；提交会把当前所有未提交的内容一起提交（Ctrl + Enter 提交）"
            @keydown.ctrl.enter.prevent="submitCommit"
          ></textarea>
          <div class="crd-commit-ops">
            <span class="crd-commit-tip">提交当前所有未提交的内容</span>
            <button type="button" class="crd-btn crd-btn-primary" :disabled="committing" @click="submitCommit">
              {{ committing ? "提交中…" : "提交" }}
            </button>
          </div>
        </div>
      </section>
    </div>

    <CodeCommandDialog v-model="cmdDlgShow" :repo-id="repo.id" :command="cmdEditing" @saved="loadCommands" />
  </aside>
</template>

<script setup>
import { ref, watch } from "vue";
import { toast } from "../../../../toast.js";
import { confirmDialog } from "../../../../utils/confirm.js";
import {
  listCodeCommands,
  deleteCodeCommand,
  runCodeCommand,
  getCodeGitLog,
  commitCodeRepo,
} from "../../../../api/modules/code.js";
import CodeCommandDialog from "./CodeCommandDialog.vue";

const props = defineProps({
  repo: { type: Object, required: true },
  // 外部（右上角刷新）变化时重新拉命令与 git
  refreshKey: { type: Number, default: 0 },
});
defineEmits(["close"]);

// ===== 命令 =====
const commands = ref([]);
const runningId = ref("");
const output = ref(null);
const cmdDlgShow = ref(false);
const cmdEditing = ref(null);

async function loadCommands() {
  const res = await listCodeCommands(props.repo.id, { silent: true });
  commands.value = res?.ok ? res.data || [] : [];
}

function openAddCmd() {
  cmdEditing.value = null;
  cmdDlgShow.value = true;
}
function openEditCmd(cmd) {
  cmdEditing.value = cmd;
  cmdDlgShow.value = true;
}

async function askDeleteCmd(cmd) {
  const ok = await confirmDialog({ message: `确认删除命令「${cmd.name}」？`, confirmText: "删除" });
  if (!ok) return;
  const res = await deleteCodeCommand(props.repo.id, cmd.id, { silent: true });
  if (res?.ok) {
    toast("已删除");
    loadCommands();
  } else toast(res?.error || "删除失败", "error");
}

async function runCmd(cmd, shell) {
  if (runningId.value) return;
  runningId.value = cmd.id;
  try {
    const res = await runCodeCommand(props.repo.id, cmd.id, shell, { silent: true });
    if (res?.ok) {
      output.value = {
        name: cmd.name,
        shell,
        exitCode: res.data.exitCode,
        durationMs: res.data.durationMs,
        timedOut: res.data.timedOut,
        output: res.data.output || "",
      };
    } else {
      toast(res?.error || "执行失败", "error");
    }
  } finally {
    runningId.value = "";
  }
}

// ===== Git =====
const gitState = ref({ isGit: false, commits: [], error: "" });
const gitLoading = ref(false);
const commitMsg = ref("");
const committing = ref(false);

async function loadGit() {
  gitLoading.value = true;
  try {
    const res = await getCodeGitLog(props.repo.id, { silent: true });
    if (res?.ok && res.data) {
      gitState.value = { isGit: !!res.data.isGit, commits: res.data.commits || [], error: res.data.error || "" };
    } else {
      gitState.value = { isGit: false, commits: [], error: res?.error || "" };
    }
  } finally {
    gitLoading.value = false;
  }
}

async function submitCommit() {
  if (committing.value) return;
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

// 切换仓库 / 外部刷新：重拉命令与 git，清空输出与提交信息
watch(
  () => [props.repo?.id, props.refreshKey],
  ([id], old) => {
    if (!id) return;
    commands.value = [];
    output.value = null;
    gitState.value = { isGit: false, commits: [], error: "" };
    commitMsg.value = "";
    loadCommands();
    loadGit();
  },
  { immediate: true }
);

// ===== 时间格式 =====
function fmtDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function fmtGitDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso).slice(0, 10);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
</script>

<style scoped>
.crd {
  flex: 0 0 380px;
  width: 380px;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  background: var(--bg-card);
  overflow: hidden;
}
.crd-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--border-light);
}
.crd-title {
  flex: 1;
  min-width: 0;
  font-size: 13.5px;
  font-weight: 700;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.crd-close {
  flex: none;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--text-tertiary);
  font-size: 13px;
  cursor: pointer;
}
.crd-close:hover {
  background: var(--bg-hover);
  color: var(--text);
}
.crd-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 12px 14px 16px;
}

/* 基础信息 */
.crd-sec {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.crd-kv {
  display: flex;
  gap: 10px;
  font-size: 12px;
  line-height: 1.6;
}
.crd-k {
  flex: 0 0 60px;
  color: var(--text-tertiary);
}
.crd-v {
  flex: 1;
  min-width: 0;
  color: var(--text);
  word-break: break-all;
}
.crd-path {
  font-family: Consolas, "Courier New", monospace;
  font-size: 11.5px;
}
.crd-num {
  font-variant-numeric: tabular-nums;
}
.crd-dash {
  color: var(--text-tertiary);
}
.crd-chip {
  display: inline-block;
  margin: 0 4px 4px 0;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--bg-hover);
  color: var(--text-secondary);
  font-size: 11px;
}

/* 区块头 */
.crd-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--border-light);
}
.crd-sec-title {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text);
}
.crd-btn {
  flex: none;
  height: 26px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: transparent;
  color: var(--text);
  font-size: 11.5px;
  font-family: inherit;
  cursor: pointer;
}
.crd-btn:hover:not(:disabled) {
  border-color: var(--text-secondary);
}
.crd-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.crd-btn-plain {
  border-color: var(--border-light);
  color: var(--text-secondary);
}
.crd-btn-danger:hover:not(:disabled) {
  border-color: #d33;
  color: #d33;
}
.crd-btn-primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.crd-btn-primary:hover:not(:disabled) {
  filter: brightness(1.06);
}
.crd-empty-block {
  padding: 14px 0;
  text-align: center;
  font-size: 12px;
  color: var(--text-tertiary);
}
.crd-error {
  padding: 6px 8px;
  border-radius: 6px;
  background: var(--bg-hover);
  font-size: 11.5px;
  color: var(--status-delay-text, #b45309);
  word-break: break-all;
}

/* 命令列表 */
.crd-cmds {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.crd-cmd {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 10px;
  border: 1px solid var(--border-light);
  border-radius: 8px;
}
.crd-cmd-head {
  display: flex;
  align-items: center;
  gap: 6px;
}
.crd-cmd-name {
  flex: 1;
  min-width: 0;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.crd-cmd-ops {
  flex: none;
  display: inline-flex;
  gap: 4px;
}
.crd-cmd-text {
  display: block;
  padding: 5px 8px;
  border-radius: 6px;
  background: var(--bg-hover);
  font-family: Consolas, "Courier New", monospace;
  font-size: 11.5px;
  color: var(--text);
  word-break: break-all;
  white-space: pre-wrap;
}
.crd-cmd-remark {
  font-size: 11px;
  color: var(--text-tertiary);
}
.crd-pop {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.crd-pop-btn {
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--border-light);
  border-radius: 6px;
  background: var(--bg-card);
  color: var(--text);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  text-align: left;
}
.crd-pop-btn:hover {
  border-color: var(--accent);
}
.crd-out {
  border: 1px solid var(--border-light);
  border-radius: 8px;
  overflow: hidden;
}
.crd-out-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  background: var(--bg-hover);
  font-size: 11px;
  color: var(--text-secondary);
}
.crd-out-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.crd-out-meta {
  flex: none;
  font-variant-numeric: tabular-nums;
  color: var(--text-tertiary);
}
.crd-out-body {
  margin: 0;
  max-height: 220px;
  overflow: auto;
  padding: 8px 10px;
  font-family: Consolas, "Courier New", monospace;
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--text);
  white-space: pre-wrap;
  word-break: break-all;
}

/* Git */
.crd-git-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 240px;
  overflow-y: auto;
}
.crd-git-item {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  padding: 5px 0;
  border-bottom: 1px solid var(--border-light);
  font-size: 11.5px;
}
.crd-git-item:last-child {
  border-bottom: none;
}
.crd-git-hash {
  flex: none;
  font-family: Consolas, "Courier New", monospace;
  color: var(--text-tertiary);
}
.crd-git-subject {
  flex: 1 1 100%;
  min-width: 0;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.crd-git-meta {
  flex: 1 1 100%;
  font-size: 10.5px;
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}
.crd-commit {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
}
.crd-commit-input {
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
.crd-commit-input:focus {
  border-color: var(--accent);
}
.crd-commit-ops {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.crd-commit-tip {
  font-size: 11px;
  color: var(--text-tertiary);
}
</style>
