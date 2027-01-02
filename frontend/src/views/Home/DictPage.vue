<template>
  <div class="dict-page">
    <div class="dict-wrap">
      <!-- 左：分类 -->
      <aside class="dict-cats">
        <div class="dict-cats-head">
          <span class="dict-cats-title">字典分类</span>
          <button class="dict-btn dict-btn-sm" @click="openCatDialog()">+ 分类</button>
        </div>
        <div v-if="!catLoading && !categories.length" class="dict-empty-sm">还没有分类，点击右上角添加</div>
        <div class="dict-cat-list">
          <div
            v-for="(c, idx) in categories"
            :key="c.id"
            class="dict-cat"
            :class="{ active: c.id === activeCatId }"
            @click="selectCategory(c.id)"
          >
            <span class="dict-cat-name" :title="c.name">{{ c.name }}</span>
            <span v-if="c.builtin" class="dict-badge">内置</span>
            <span class="dict-cat-count">{{ c.itemCount }}</span>
            <div class="dict-cat-ops">
              <button :disabled="idx === 0" title="上移" @click.stop="moveCat(idx, -1)">↑</button>
              <button :disabled="idx === categories.length - 1" title="下移" @click.stop="moveCat(idx, 1)">↓</button>
              <button title="重命名" @click.stop="openCatDialog(c)">✎</button>
              <button v-if="!c.builtin" title="删除" @click.stop="removeCat(c)">✕</button>
            </div>
          </div>
        </div>
      </aside>

      <!-- 右：明细 -->
      <main class="dict-items">
        <template v-if="activeCat">
          <div class="dict-items-head">
            <div class="dict-items-title">
              <span class="dict-items-name">{{ activeCat.name }}</span>
              <span v-if="activeCat.remark" class="dict-items-remark" :title="activeCat.remark">{{ activeCat.remark }}</span>
            </div>
            <div class="dict-items-actions">
              <input v-model="keyword" class="dict-search" placeholder="搜索名称 / 值 / 备注..." />
              <button class="dict-btn dict-btn-primary" @click="openItemDialog()">+ 添加明细</button>
            </div>
          </div>

          <div class="dict-table-wrap">
            <table class="dict-table">
              <thead>
                <tr>
                  <th>名称</th>
                  <th>值</th>
                  <th>备注</th>
                  <th class="col-switch">启用</th>
                  <th class="col-ref">引用</th>
                  <th class="col-ops">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="it in filteredItems" :key="it.id">
                  <td class="dict-c-name" :title="it.name">{{ it.name }}</td>
                  <td class="dict-c-val"><span class="dict-val" :title="it.value">{{ it.value }}</span></td>
                  <td class="dict-c-remark" :title="it.remark">{{ it.remark || "—" }}</td>
                  <td class="col-switch">
                    <AppSwitch :model-value="it.enabled" @update:model-value="(v) => toggleEnabled(it, v)" />
                  </td>
                  <td class="col-ref">{{ it.refCount || "—" }}</td>
                  <td class="col-ops">
                    <div class="dict-row-ops">
                      <button :disabled="!canMove(it, -1)" title="上移" @click="moveItem(it, -1)">↑</button>
                      <button :disabled="!canMove(it, 1)" title="下移" @click="moveItem(it, 1)">↓</button>
                      <button class="op-text" @click="openItemDialog(it)">编辑</button>
                      <button class="op-text op-danger" @click="removeItem(it)">删除</button>
                    </div>
                  </td>
                </tr>
                <tr v-if="!filteredItems.length">
                  <td colspan="6" class="dict-table-empty">
                    {{ items.length ? "没有匹配的明细" : "该分类下还没有明细" }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
        <div v-else class="dict-empty">请选择左侧分类，或新增一个分类</div>
      </main>
    </div>

    <!-- 分类新增 / 改名 -->
    <FormDialog
      v-model:show="catShow"
      :title="catEdit ? '编辑分类' : '添加分类'"
      :width="420"
      :height="340"
      :form="catForm"
      :rules="catRules"
      :saving="catSaving"
      @save="saveCat"
    >
      <el-form-item label="分类名称" prop="name">
        <el-input v-model="catForm.name" maxlength="20" show-word-limit placeholder="如：项目集" />
      </el-form-item>
      <el-form-item label="备注">
        <el-input v-model="catForm.remark" maxlength="200" placeholder="可选" />
      </el-form-item>
    </FormDialog>

    <!-- 明细新增 / 编辑 -->
    <FormDialog
      v-model:show="itemShow"
      :title="itemEdit ? '编辑明细' : '添加明细'"
      :width="460"
      :height="430"
      :form="itemForm"
      :rules="itemRules"
      :saving="itemSaving"
      @save="saveItem"
    >
      <el-form-item label="名称" prop="name">
        <el-input v-model="itemForm.name" maxlength="20" show-word-limit placeholder="下拉展示的名称" />
      </el-form-item>
      <el-form-item label="值" prop="value">
        <el-input v-model="itemForm.value" :disabled="!!itemEdit" maxlength="50" placeholder="存储值（创建后不可修改）" />
        <div v-if="itemEdit" class="dict-form-tip">值创建后不可修改</div>
      </el-form-item>
      <el-form-item label="备注">
        <el-input v-model="itemForm.remark" maxlength="200" placeholder="可选" />
      </el-form-item>
      <el-form-item label="启用">
        <AppSwitch v-model="itemForm.enabled" />
      </el-form-item>
    </FormDialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from "vue";
import { toast } from "../../toast.js";
import { confirmDialog } from "../../utils/confirm.js";
import FormDialog from "../../components/FormDialog.vue";
import AppSwitch from "../../components/AppSwitch.vue";
import {
  listDictCategories,
  createDictCategory,
  updateDictCategory,
  deleteDictCategory,
  reorderDictCategories,
  listDictItems,
  createDictItem,
  updateDictItem,
  deleteDictItem,
  reorderDictItems,
} from "../../api/modules/dict.js";

const emit = defineEmits(["changed"]);

const categories = ref([]);
const activeCatId = ref("");
const items = ref([]);
const keyword = ref("");
const catLoading = ref(true);

const activeCat = computed(() => categories.value.find((c) => c.id === activeCatId.value) || null);

const filteredItems = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  if (!kw) return items.value;
  return items.value.filter((it) =>
    [it.name, it.value, it.remark].some((v) => String(v || "").toLowerCase().includes(kw))
  );
});

// ===== 数据加载 =====

async function loadCategories() {
  const res = await listDictCategories();
  if (res?.ok) {
    categories.value = res.data || [];
    if (!categories.value.some((c) => c.id === activeCatId.value)) {
      activeCatId.value = categories.value[0]?.id || "";
    }
    if (activeCatId.value) await loadItems();
    else items.value = [];
  } else {
    toast(res?.error || "加载字典分类失败", "error");
  }
  catLoading.value = false;
}

async function loadItems() {
  if (!activeCatId.value) {
    items.value = [];
    return;
  }
  const res = await listDictItems({ categoryId: activeCatId.value });
  if (res?.ok) items.value = res.data || [];
  else toast(res?.error || "加载字典明细失败", "error");
}

function selectCategory(id) {
  if (id === activeCatId.value) return;
  activeCatId.value = id;
  keyword.value = "";
  loadItems();
}

// ===== 分类操作 =====

const catShow = ref(false);
const catEdit = ref(null);
const catSaving = ref(false);
const catForm = reactive({ name: "", remark: "" });
const catRules = {
  name: [{ required: true, message: "请填写分类名称", trigger: "blur" }],
};

function openCatDialog(cat = null) {
  catEdit.value = cat;
  catForm.name = cat?.name || "";
  catForm.remark = cat?.remark || "";
  catShow.value = true;
}

async function saveCat() {
  if (catSaving.value) return;
  const name = catForm.name.trim();
  if (!name) return;
  catSaving.value = true;
  try {
    const res = catEdit.value
      ? await updateDictCategory(catEdit.value.id, { name, remark: catForm.remark })
      : await createDictCategory({ name, remark: catForm.remark });
    if (!res?.ok) {
      toast(res?.error || "保存分类失败", "error");
      return;
    }
    catShow.value = false;
    if (!catEdit.value) activeCatId.value = res.data.id;
    await loadCategories();
    emit("changed");
  } finally {
    catSaving.value = false;
  }
}

async function removeCat(cat) {
  const ok = await confirmDialog({
    message: `确认删除分类「${cat.name}」？`,
    confirmText: "确认删除",
  });
  if (!ok) return;
  const res = await deleteDictCategory(cat.id, { silent: true });
  if (!res?.ok) {
    toast(res?.error || "删除分类失败", "error");
    return;
  }
  if (activeCatId.value === cat.id) activeCatId.value = "";
  await loadCategories();
  emit("changed");
}

async function moveCat(idx, delta) {
  const to = idx + delta;
  if (to < 0 || to >= categories.value.length) return;
  const list = [...categories.value];
  [list[idx], list[to]] = [list[to], list[idx]];
  categories.value = list;
  const res = await reorderDictCategories(list.map((c) => c.id), { silent: true });
  if (!res?.ok) {
    toast(res?.error || "排序失败", "error");
    loadCategories();
  }
}

// ===== 明细操作 =====

const itemShow = ref(false);
const itemEdit = ref(null);
const itemSaving = ref(false);
const itemForm = reactive({ name: "", value: "", remark: "", enabled: true });
const itemRules = {
  name: [{ required: true, message: "请填写名称", trigger: "blur" }],
  value: [{ required: true, message: "请填写值", trigger: "blur" }],
};

function openItemDialog(item = null) {
  if (!activeCatId.value) return;
  itemEdit.value = item;
  itemForm.name = item?.name || "";
  itemForm.value = item?.value || "";
  itemForm.remark = item?.remark || "";
  itemForm.enabled = item ? !!item.enabled : true;
  itemShow.value = true;
}

async function saveItem() {
  if (itemSaving.value) return;
  const name = itemForm.name.trim();
  const value = itemForm.value.trim();
  if (!name || (!itemEdit.value && !value)) return;
  itemSaving.value = true;
  try {
    const res = itemEdit.value
      ? await updateDictItem(itemEdit.value.id, {
          name,
          remark: itemForm.remark,
          enabled: itemForm.enabled,
        })
      : await createDictItem({
          categoryId: activeCatId.value,
          name,
          value,
          remark: itemForm.remark,
          enabled: itemForm.enabled,
        });
    if (!res?.ok) {
      toast(res?.error || "保存明细失败", "error");
      return;
    }
    itemShow.value = false;
    await Promise.all([loadItems(), loadCategories()]);
    emit("changed");
  } finally {
    itemSaving.value = false;
  }
}

async function toggleEnabled(item, val) {
  const res = await updateDictItem(item.id, { enabled: !!val }, { silent: true });
  if (!res?.ok) {
    toast(res?.error || "状态更新失败", "error");
    return;
  }
  item.enabled = !!val;
  emit("changed");
}

async function removeItem(item) {
  const ok = await confirmDialog({
    message: `确认删除明细「${item.name}」？`,
    confirmText: "确认删除",
  });
  if (!ok) return;
  const res = await deleteDictItem(item.id, { silent: true });
  if (!res?.ok) {
    toast(res?.error || "删除明细失败", "error");
    return;
  }
  await Promise.all([loadItems(), loadCategories()]);
  emit("changed");
}

function canMove(item, delta) {
  const idx = items.value.findIndex((x) => x.id === item.id);
  const to = idx + delta;
  return idx >= 0 && to >= 0 && to < items.value.length;
}

async function moveItem(item, delta) {
  const idx = items.value.findIndex((x) => x.id === item.id);
  const to = idx + delta;
  if (idx < 0 || to < 0 || to >= items.value.length) return;
  const list = [...items.value];
  [list[idx], list[to]] = [list[to], list[idx]];
  items.value = list;
  const res = await reorderDictItems(list.map((x) => x.id), { silent: true });
  if (!res?.ok) {
    toast(res?.error || "排序失败", "error");
    loadItems();
  }
}

onMounted(() => {
  loadCategories();
});
</script>

<style scoped>
.dict-page {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 14px 28px 22px;
  overflow: hidden;
}
.dict-wrap {
  flex: 1;
  min-height: 0;
  display: flex;
  gap: 14px;
}

/* ===== 左：分类 ===== */
.dict-cats {
  flex: 0 0 244px;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  background: var(--bg-card);
  overflow: hidden;
}
.dict-cats-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 10px 10px 14px;
  border-bottom: 1px solid var(--border-light);
}
.dict-cats-title {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text);
}
.dict-cat-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dict-cat {
  flex: none; /* 列表超长时不被压缩，保持行高、由列表滚动 */
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 10px 0 12px;
  border-radius: var(--radius-sm, 6px);
  cursor: pointer;
  color: var(--text-secondary);
  font-size: 13.5px;
  transition: background var(--duration-fast, 0.14s) ease, color var(--duration-fast, 0.14s) ease;
}
.dict-cat:hover { background: var(--bg-hover); color: var(--text); }
.dict-cat.active { background: var(--bg-hover); color: var(--text); font-weight: 600; }
.dict-cat-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dict-badge {
  flex: 0 0 auto;
  font-size: 10px;
  padding: 0 4px;
  line-height: 1.5;
  border: 1px solid var(--border);
  border-radius: 4px;
  color: var(--text-tertiary);
}
.dict-cat-count {
  flex: 0 0 auto;
  font-size: 10.5px;
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}
.dict-cat-ops {
  display: none;
  align-items: center;
  gap: 2px;
}
.dict-cat:hover .dict-cat-ops { display: inline-flex; }
.dict-cat:hover .dict-cat-count { display: none; }
.dict-cat-ops button {
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 3px;
  background: transparent;
  color: var(--text-tertiary);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.dict-cat-ops button:hover { background: var(--border-light); color: var(--text); }
.dict-cat-ops button:disabled { opacity: 0.35; cursor: default; }
.dict-empty-sm {
  padding: 18px 12px;
  font-size: 12px;
  color: var(--text-tertiary);
  text-align: center;
}

/* ===== 右：明细 ===== */
.dict-items {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  background: var(--bg-card);
  overflow: hidden;
}
.dict-items-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--border-light);
}
.dict-items-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}
.dict-items-name {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--text);
  white-space: nowrap;
}
.dict-items-remark {
  font-size: 11.5px;
  color: var(--text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dict-items-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.dict-search {
  width: 200px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--border-light);
  border-radius: 6px;
  background: var(--bg-card);
  color: var(--text);
  font-size: 12px;
  font-family: inherit;
  outline: none;
}
.dict-search:focus { border-color: var(--border); }
.dict-btn {
  height: 28px;
  padding: 0 12px;
  border: 1px solid var(--border-light);
  border-radius: 6px;
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  transition: all var(--duration-fast, 0.14s) ease;
  white-space: nowrap;
}
.dict-btn:hover { color: var(--text); border-color: var(--border); background: var(--bg-hover); }
.dict-btn-sm { height: 24px; padding: 0 8px; font-size: 11.5px; }
.dict-btn-primary {
  background: var(--text);
  border-color: var(--text);
  color: #fff;
  font-weight: 600;
}
.dict-btn-primary:hover { background: var(--accent-hover); border-color: var(--accent-hover); color: #fff; }

.dict-table-wrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
.dict-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
}
.dict-table thead th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--bg-hover);
  text-align: left;
  font-weight: 600;
  color: var(--text-secondary);
  padding: 7px 10px;
  border-bottom: 1px solid var(--border-light);
  white-space: nowrap;
}
.dict-table tbody td {
  padding: 7px 10px;
  border-bottom: 1px solid var(--border-light);
  vertical-align: middle;
  color: var(--text);
}
.dict-table tbody tr:hover td { background: var(--bg-hover); }
.dict-c-name { font-weight: 600; max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dict-val {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--bg-hover);
  font-family: var(--font-mono, Consolas, monospace);
  font-size: 11.5px;
  color: var(--text-secondary);
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: middle;
}
.dict-c-remark { color: var(--text-secondary); max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.col-switch { width: 60px; }
.col-ref { width: 56px; color: var(--text-tertiary); font-variant-numeric: tabular-nums; }
.col-ops { width: 170px; }
.dict-row-ops { display: flex; align-items: center; gap: 4px; }
.dict-row-ops button {
  height: 22px;
  min-width: 22px;
  padding: 0 6px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--text-tertiary);
  font-size: 11.5px;
  font-family: inherit;
  cursor: pointer;
  line-height: 1;
}
.dict-row-ops button:hover { background: var(--bg-card); border-color: var(--border-light); color: var(--text); }
.dict-row-ops button:disabled { opacity: 0.35; cursor: default; }
.dict-row-ops .op-danger:hover { color: #b33a3a; }
.dict-table-empty {
  text-align: center;
  padding: 32px 12px !important;
  color: var(--text-tertiary);
}
.dict-empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-tertiary);
  font-size: 13px;
}
.dict-form-tip {
  margin-top: 4px;
  font-size: 11.5px;
  color: var(--text-tertiary);
}
</style>
