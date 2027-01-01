/**
 * 临时任务便签：富文本清理、纯文本提取、图片压缩
 * 便签内容同时保存 content（纯文本，供搜索/FTS/转正式任务名称）与 contentHtml（富文本展示）
 */

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** 旧纯文本内容转富文本：转义 + 保留换行 */
export function plainToHtml(text) {
  return escapeHtml(String(text ?? "").replace(/\r\n?/g, "\n")).replace(/\n/g, "<br>");
}

const ALLOWED_TAGS = new Set([
  "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "DEL",
  "BR", "P", "DIV", "OL", "UL", "LI",
]);
const DROP_WITH_CONTENT = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "TEMPLATE"]);

function isSafeImageSrc(src) {
  return /^(data:image\/(png|jpe?g|gif|webp);base64,|https?:\/\/)/i.test(String(src || ""));
}

/** 白名单清理便签 HTML（与后端 sanitizeQuickHtml 一致），返回可安全渲染的 HTML */
export function sanitizeNoteHtml(html) {
  const raw = String(html ?? "");
  if (!raw) return "";
  const doc = new DOMParser().parseFromString(`<div id="__root">${raw}</div>`, "text/html");
  const root = doc.body.querySelector("#__root");
  const out = document.createElement("div");

  function walk(src, dest) {
    for (const node of src.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        dest.appendChild(document.createTextNode(node.nodeValue || ""));
        continue;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = node.tagName.toUpperCase();
      if (DROP_WITH_CONTENT.has(tag)) continue;
      if (tag === "IMG") {
        const src = node.getAttribute("src") || "";
        if (!isSafeImageSrc(src)) continue;
        const img = document.createElement("img");
        img.setAttribute("src", src);
        const alt = node.getAttribute("alt");
        if (alt) img.setAttribute("alt", alt);
        dest.appendChild(img);
        continue;
      }
      if (ALLOWED_TAGS.has(tag)) {
        if (tag === "BR") {
          dest.appendChild(document.createElement("br"));
          continue;
        }
        const el = document.createElement(tag.toLowerCase());
        walk(node, el);
        dest.appendChild(el);
        continue;
      }
      // 未列入白名单的标签：去掉标签本身，保留文字内容
      walk(node, dest);
    }
  }

  walk(root, out);
  const hasImg = !!out.querySelector("img");
  const text = (out.textContent || "").replace(/[\u200b\u00a0]/g, " ").replace(/\s+/g, " ").trim();
  if (!hasImg && !text) return "";
  return out.innerHTML;
}

/** 便签 Canva/HTML → 纯文本（保留换行；图片记作 [图片]） */
export function noteHtmlToPlainText(html) {
  const raw = String(html ?? "");
  if (!raw) return "";
  const doc = new DOMParser().parseFromString(`<div id="__root">${raw}</div>`, "text/html");
  const root = doc.body.querySelector("#__root");
  const blocks = new Set(["P", "DIV", "LI"]);
  function walk(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || "";
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const tag = node.tagName.toUpperCase();
    if (DROP_WITH_CONTENT.has(tag)) return "";
    if (tag === "IMG") return "[图片]";
    if (tag === "BR") return "\n";
    let out = "";
    for (const child of node.childNodes) out += walk(child);
    if (blocks.has(tag)) out += "\n";
    return out;
  }
  return walk(root || doc.body)
    .replace(/\r\n?/g, "\n")
    .replace(/\u200b/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** 便签初始 HTML：优先富文本，旧数据回退转义纯文本 */
export function noteInitialHtml(task) {
  const html = sanitizeNoteHtml(task?.contentHtml || "");
  if (html) return html;
  return plainToHtml(task?.content || "");
}

/**
 * 一键整理：按创建顺序把便签排成不重叠的网格（保留各自宽高，超出视口宽度自动换行）
 * @param {Array} tasks 全部未归档便签
 * @param {number} viewportWidth 画布可视宽度
 * @param {{marginLeft?: number, marginTop?: number}} [options] 初始位置边距（默认 40/40）
 * @returns {Array<{id,x,y,zIndex}>}
 */
export function packQuickNotes(tasks, viewportWidth, options = {}) {
  const list = Array.isArray(tasks) ? tasks.filter(Boolean) : [];
  const marginLeft = Number.isFinite(Number(options.marginLeft)) ? Math.max(0, Number(options.marginLeft)) : 40;
  const marginTop = Number.isFinite(Number(options.marginTop)) ? Math.max(0, Number(options.marginTop)) : 40;
  const gap = 24;
  const minW = 220;
  const minH = 160;
  const width = Number(viewportWidth) > 0 ? Number(viewportWidth) : 1200;
  const rightLimit = Math.max(marginLeft + minW, width - marginLeft);
  const sorted = [...list].sort((a, b) => {
    const ta = String(a.createdAt || "");
    const tb = String(b.createdAt || "");
    if (ta !== tb) return ta.localeCompare(tb);
    return String(a.id || "").localeCompare(String(b.id || ""));
  });
  const out = [];
  let x = marginLeft;
  let y = marginTop;
  let rowH = 0;
  sorted.forEach((t, i) => {
    const w = Math.max(minW, Number(t.width) || 340);
    const h = Math.max(minH, Number(t.height) || 260);
    if (x > marginLeft && x + w > rightLimit) {
      x = marginLeft;
      y += rowH + gap;
      rowH = 0;
    }
    out.push({ id: t.id, x, y, zIndex: i + 1 });
    x += w + gap;
    rowH = Math.max(rowH, h);
  });
  return out;
}

/** 图片文件压缩为 data URL（最长边 1600，png 保留透明，gif 保留原始动图） */
export function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error("缺少图片"));
    const nameOk = /\.(png|jpe?g|gif|webp)$/i.test(file.name || "");
    const typeOk = /^image\/(png|jpeg|gif|webp)$/i.test(file.type || "");
    if (!nameOk && !typeOk) return reject(new Error("仅支持 png / jpg / jpeg / gif / webp 图片"));

    const reader = new FileReader();
    reader.onerror = () => reject(new Error("图片读取失败"));
    reader.onload = (ev) => {
      const dataUrl = String(ev.target?.result || "");
      // GIF 直接保留原图，避免 canvas 处理后丢失动画
      if (/^image\/gif$/i.test(file.type) || /\.gif$/i.test(file.name || "")) {
        resolve(dataUrl);
        return;
      }
      const img = document.createElement("img");
      img.onload = () => {
        try {
          const MAX = 1600;
          const scale = Math.min(1, MAX / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round((img.width || 1) * scale));
          const h = Math.max(1, Math.round((img.height || 1) * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          const isPng = /image\/png/i.test(file.type) || /\.png$/i.test(file.name || "");
          const mime = isPng ? "image/png" : "image/jpeg";
          resolve(canvas.toDataURL(mime, isPng ? undefined : 0.85));
        } catch (err) {
          reject(new Error("图片处理失败"));
        }
      };
      img.onerror = () => reject(new Error("图片解析失败"));
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}
