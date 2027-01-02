/**
 * 项目详情 Tab 配置（全局一份，由设置页「界面」统一维护）
 *
 * 存在 localStorage 的 neo-pm-tab-config：{ order: [...key], hidden: [...key] }。
 * 只有全局配置：所有项目共用，不再有按项目覆盖的配置。
 */

// tab 定义：默认顺序 任务》需求》方案》验证》备注》文件》审计
export const TAB_DEFS = [
  { key: "tasks", label: "任务", svg: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 12l2 2 4-4"/>' },
  { key: "requirements", label: "需求", svg: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>' },
  { key: "plans", label: "方案", svg: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/>' },
  { key: "verification", label: "验证", svg: '<path d="M9 11l3 3 8-8"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>' },
  { key: "notes", label: "备注", svg: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>' },
  { key: "files", label: "文件", svg: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>' },
  { key: "audit", label: "审计", svg: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>' },
];
export const DEFAULT_TAB_ORDER = TAB_DEFS.map((t) => t.key);
export const GLOBAL_TAB_KEY = "neo-pm-tab-config";
/** 保存后广播的事件：项目详情在 v-show 下常驻，靠它即时同步 */
export const TAB_CONFIG_EVENT = "neo-pm:tab-config-changed";

const VALID_KEYS = new Set(DEFAULT_TAB_ORDER);

export function tabLabel(key) {
  return TAB_DEFS.find((d) => d.key === key)?.label || key;
}

export function tabSvg(key) {
  return TAB_DEFS.find((d) => d.key === key)?.svg || "";
}

/**
 * 规整配置：过滤无效 key（历史配置可能残留已删除的 tab，如 knowledge），
 * 配置里缺失的 tab（新增 tab，如「验证」）追加到末尾，避免老配置吞掉新 tab。
 */
export function normalizeTabConfig(cfg) {
  const order = [];
  const seen = new Set();
  if (Array.isArray(cfg?.order)) {
    for (const k of cfg.order) {
      if (VALID_KEYS.has(k) && !seen.has(k)) {
        seen.add(k);
        order.push(k);
      }
    }
  }
  for (const k of DEFAULT_TAB_ORDER) if (!seen.has(k)) order.push(k);
  const hidden = Array.isArray(cfg?.hidden) ? cfg.hidden.filter((k) => VALID_KEYS.has(k)) : [];
  return { order, hidden };
}

/** 读取全局 tab 配置；无配置或损坏时返回默认 */
export function readTabConfig() {
  try {
    const raw = localStorage.getItem(GLOBAL_TAB_KEY);
    if (raw) {
      const cfg = JSON.parse(raw);
      if (Array.isArray(cfg?.order)) return normalizeTabConfig(cfg);
    }
  } catch { /* 损坏的配置按默认处理 */ }
  return { order: [...DEFAULT_TAB_ORDER], hidden: [] };
}

/** 保存全局 tab 配置（先规整）；返回实际落盘内容 */
export function saveTabConfig(cfg) {
  const next = normalizeTabConfig(cfg);
  try { localStorage.setItem(GLOBAL_TAB_KEY, JSON.stringify(next)); } catch { /* quota */ }
  // 项目详情在 v-show 下常驻，不重新挂载；用自定义事件即时同步新配置
  try { window.dispatchEvent(new CustomEvent(TAB_CONFIG_EVENT)); } catch { /* 非浏览器环境 */ }
  return next;
}

/** 可见 tab 顺序（按配置）；若全部被隐藏则回落为全部可见，避免 tab 条空白 */
export function getVisibleTabs(cfg) {
  const { order, hidden } = normalizeTabConfig(cfg);
  const visible = order.filter((k) => !hidden.includes(k));
  return visible.length ? visible : [...order];
}
