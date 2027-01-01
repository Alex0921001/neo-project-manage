import { describe, it, expect } from "vitest";
import { sanitizeNoteHtml, plainToHtml, noteHtmlToPlainText, noteInitialHtml, packQuickNotes } from "./quickNote.js";

describe("临时任务便签富文本工具", () => {
  it("sanitizeNoteHtml 过滤脚本与事件，保留基本格式和图片", () => {
    const html = '<div onclick="evil()"><b>标题</b><script>alert(1)</script><img src="data:image/png;base64,AAAA" onerror="x()"><span>说明</span></div>';
    const out = sanitizeNoteHtml(html);
    expect(out).toContain("<b>标题</b>");
    expect(out).toContain('<img src="data:image/png;base64,AAAA">');
    expect(out).toContain("说明");
    expect(out).not.toMatch(/script|onclick|onerror|span/i);
  });

  it("空内容 / 仅空白标签返回空字符串", () => {
    expect(sanitizeNoteHtml("")).toBe("");
    expect(sanitizeNoteHtml("<div><br></div>")).toBe("");
    expect(sanitizeNoteHtml("<p>&nbsp; </p>")).toBe("");
  });

  it("plainToHtml 转义并保留换行", () => {
    expect(plainToHtml("a < b\nc")).toBe("a &lt; b<br>c");
  });

  it("noteHtmlToPlainText 提取纯文本并把图片记作 [图片]", () => {
    const text = noteHtmlToPlainText("<ul><li>一</li><li><b>二</b></li></ul><img src=\"data:image/png;base64,AAAA\">");
    expect(text).toContain("一");
    expect(text).toContain("二");
    expect(text).toContain("[图片]");
  });

  it("noteInitialHtml 优先富文本，旧数据回退纯文本转义", () => {
    expect(noteInitialHtml({ content: "旧内容", contentHtml: "<b>新内容</b>" })).toBe("<b>新内容</b>");
    expect(noteInitialHtml({ content: "a\nb", contentHtml: "" })).toBe("a<br>b");
  });

  it("packQuickNotes 按创建顺序网格排列，保留宽高并自动换行", () => {
    const tasks = [
      { id: "c", createdAt: "2026-01-03", width: 340, height: 260 },
      { id: "a", createdAt: "2026-01-01", width: 340, height: 300 },
      { id: "b", createdAt: "2026-01-02", width: 340, height: 260 },
      { id: "d", createdAt: "2026-01-04", width: 340, height: 260 },
    ];
    const out = packQuickNotes(tasks, 1200);
    expect(out.map((x) => x.id)).toEqual(["a", "b", "c", "d"]);
    expect(out[0]).toEqual({ id: "a", x: 40, y: 40, zIndex: 1 });
    expect(out[1]).toEqual({ id: "b", x: 404, y: 40, zIndex: 2 });
    expect(out[2]).toEqual({ id: "c", x: 768, y: 40, zIndex: 3 });
    expect(out[3]).toEqual({ id: "d", x: 40, y: 364, zIndex: 4 });
  });

  it("packQuickNotes 支持自定义初始边距（对齐工具条）", () => {
    const tasks = [{ id: "a", createdAt: "2026-01-01", width: 300, height: 200 }];
    const out = packQuickNotes(tasks, 1200, { marginLeft: 20, marginTop: 12 });
    expect(out[0]).toEqual({ id: "a", x: 20, y: 12, zIndex: 1 });
  });
});
