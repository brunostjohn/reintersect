// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { getBaseExtensions, tableRows } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vitest";
import { PasteMarkdown } from "./pasteMarkdown";

const editors: Editor[] = [];

const createEditor = (content = "<p></p>") => {
  const editor = new Editor({
    element: document.createElement("div"),
    content,
    extensions: [StarterKit.configure({ heading: { levels: [1, 2, 3] } }), PasteMarkdown],
  });
  editors.push(editor);
  return editor;
};

interface PasteOptions {
  editor: Editor;
  text: string;
  html?: string;
  plain?: boolean;
}

const paste = ({ editor, text, html = "", plain = false }: PasteOptions) => {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  const formats: Record<string, string> = { "text/plain": text, "text/html": html };
  Object.defineProperty(event, "clipboardData", {
    value: { getData: (type: string) => formats[type] ?? "", files: [] },
  });

  if (plain) {
    editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", shiftKey: true }));
  }

  editor.view.dom.dispatchEvent(event);
  editor.view.dom.dispatchEvent(new KeyboardEvent("keyup", { key: "Shift" }));
};

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
});

describe("Markdown paste", () => {
  it("converts a plain-text Markdown heading into a heading node", () => {
    const editor = createEditor();
    paste({ editor, text: "## Title" });

    expect(editor.getJSON().content?.[0]).toEqual({
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Title" }],
    });
  });

  it("parses lists, blockquotes, inline marks, links, and fenced code", () => {
    const editor = createEditor();
    paste({
      editor,
      text: "## Title\n\n- **Bold**\n- *Italic* and [link](https://example.com)\n\n> Quote\n\n```js\nconst x = 1;\n```",
    });

    const html = editor.getHTML();
    expect(html).toContain("<h2>Title</h2>");
    expect(html).toContain("<ul><li><p><strong>Bold</strong></p></li>");
    expect(html).toContain("<em>Italic</em>");
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain("<blockquote><p>Quote</p></blockquote>");
    expect(html).toContain('<code class="language-js">const x = 1;</code>');
  });

  it("prefers rich HTML over the plain-text Markdown flavor", () => {
    const editor = createEditor();
    paste({ editor, text: "## Title", html: "<p><em>HTML wins</em></p>" });

    expect(editor.getHTML()).toBe("<p><em>HTML wins</em></p>");
  });

  it("keeps an explicit plain-text paste literal", () => {
    const editor = createEditor();
    paste({ editor, text: "## Title", plain: true });

    expect(editor.getHTML()).toBe("<p>## Title</p>");
  });

  it("keeps Markdown literal inside an existing code block", () => {
    const editor = createEditor("<pre><code></code></pre>");
    editor.commands.setTextSelection(1);
    paste({ editor, text: "## Title\n**literal**" });

    expect(editor.getJSON().content?.[0]).toMatchObject({
      type: "codeBlock",
      content: [{ type: "text", text: "## Title\n**literal**" }],
    });
  });

  it("preserves ordinary text line breaks and indentation", () => {
    const editor = createEditor();
    paste({ editor, text: "First line\n  Second line\nThird line" });

    expect(editor.getHTML()).toBe("<p>First line</p><p>  Second line</p><p>Third line</p>");
  });

  it("replaces the selection and undoes the paste in one step", () => {
    const editor = createEditor("<p>Replace me</p>");
    editor.commands.selectAll();
    paste({ editor, text: "## Title\n\n- Item" });

    expect(editor.getHTML()).toContain("<h2>Title</h2>");
    expect(editor.getText()).not.toContain("Replace me");
    expect(editor.commands.undo()).toBe(true);
    expect(editor.getHTML()).toBe("<p>Replace me</p>");
  });

  it("inserts inline formatting without discarding surrounding text", () => {
    const editor = createEditor("<p>Before after</p>");
    editor.commands.setTextSelection(8);
    paste({ editor, text: "**bold** " });

    expect(editor.getHTML()).toBe("<p>Before <strong>bold</strong> after</p>");
  });

  it.each([
    "## Tasks\n\n- [x] Done\n- [ ] Pending",
    "## Example\n\nUse <Widget>hello</Widget> here.\n\n<!-- keep this -->",
    "## Results\n\n<table><tr><td>Alice</td><td>Done</td></tr></table>",
    "## Example\n\n> <Widget>hello</Widget>",
    "## Image\n\n![inline](data:image/png;base64,iVBORw0KGgo=)",
    "## Image\n\n![inline][picture]\n\n[picture]: data:image/png;base64,iVBORw0KGgo=",
    "## Title\n\nBefore ![alt](https://example.com/image.png) after",
  ])("preserves unsupported or invalid Markdown as plain text: %s", (text) => {
    const editor = new Editor({
      element: document.createElement("div"),
      extensions: [...getBaseExtensions({ type: "posts" }), PasteMarkdown],
    });
    editors.push(editor);
    paste({ editor, text });

    expect(editor.state.doc.textBetween(0, editor.state.doc.content.size, "\n")).toBe(
      text.replace(/\n+/g, "\n"),
    );
    expect(editor.getHTML()).not.toContain("<h2");
    expect(editor.getHTML()).not.toContain("<img");
    expect(() => editor.state.doc.check()).not.toThrow();
    expect(editor.commands.undo()).toBe(true);
    expect(editor.getText()).toBe("");
  });

  it("turns a GFM table into a table node where the schema has tables", () => {
    const editor = new Editor({
      element: document.createElement("div"),
      extensions: [...getBaseExtensions({ type: "posts" }), PasteMarkdown],
    });
    editors.push(editor);
    paste({
      editor,
      text: "## Results\n\n| Name | Status |\n| :--- | ---: |\n| **Alice** | Done |",
    });

    const table: JSONContent | undefined = editor.getJSON().content?.[1];

    expect(table?.type).toBe("table");
    expect(tableRows(table ?? {})).toEqual([
      ["Name", "Status"],
      ["Alice", "Done"],
    ]);
    expect(table?.content?.[0]?.content?.[0]?.type).toBe("tableHeader");
    expect(table?.content?.[1]?.content?.[1]?.attrs?.align).toBe("right");
    expect(table?.content?.[1]?.content?.[0]?.content?.[0]?.content?.[0]?.marks).toEqual([
      { type: "bold" },
    ]);
    expect(() => editor.state.doc.check()).not.toThrow();
  });

  it("keeps line breaks inside GFM table cells", () => {
    const editor = new Editor({
      element: document.createElement("div"),
      extensions: [...getBaseExtensions({ type: "posts" }), PasteMarkdown],
    });
    editors.push(editor);
    paste({ editor, text: "| Notes |\n| --- |\n| first<br>second |" });

    expect(editor.getHTML()).toContain('<td colspan="1" rowspan="1"><p>first<br>second</p></td>');
  });

  it.each([
    "| Name | Status |\n| --- | --- |\n| Use <Widget>hello</Widget> | Done |",
    "| Name | Status |\n| --- | --- |\n| ![inline](data:image/png;base64,iVBORw0KGgo=) | Done |",
  ])("keeps a GFM table with unsupported cell Markdown as plain text: %s", (text) => {
    const editor = new Editor({
      element: document.createElement("div"),
      extensions: [...getBaseExtensions({ type: "posts" }), PasteMarkdown],
    });
    editors.push(editor);
    paste({ editor, text });

    expect(editor.state.doc.textBetween(0, editor.state.doc.content.size, "\n")).toBe(text);
    expect(editor.getHTML()).not.toContain("<table");
  });

  it.each([
    "## Results\n\n| Name | Status |\n| --- | --- |\n| Alice | Done |",
    "## Results\n\n> | Name | Status |\n> | --- | --- |\n> | Alice | Done |",
  ])("keeps a GFM table as plain text where the schema has no tables: %s", (text) => {
    const editor = new Editor({
      element: document.createElement("div"),
      extensions: [...getBaseExtensions({ type: "messages" }), PasteMarkdown],
    });
    editors.push(editor);
    paste({ editor, text });

    expect(editor.state.doc.textBetween(0, editor.state.doc.content.size, "\n")).toBe(
      text.replace(/\n+/g, "\n"),
    );
    expect(editor.getHTML()).not.toContain("<table");
    expect(editor.getHTML()).not.toContain("<h2");
  });

  it.each([4, 5, 6])("clamps a level %i heading to H3", (level) => {
    const editor = createEditor();
    paste({ editor, text: `${"#".repeat(level)} Detail` });

    expect(editor.getJSON().content?.[0]).toMatchObject({
      type: "heading",
      attrs: { level: 3 },
    });
    expect(editor.getHTML()).toContain("<h3>Detail</h3>");
  });

  it("does not treat a table inside fenced code as an unsupported table", () => {
    const editor = createEditor();
    paste({ editor, text: "## Example\n\n```md\n| A | B |\n| --- | --- |\n| 1 | 2 |\n```" });

    expect(editor.getHTML()).toContain("<h2>Example</h2>");
    expect(editor.getHTML()).toContain('<code class="language-md">| A | B |');
  });

  it("keeps HTML and data-image syntax inside code without disabling Markdown", () => {
    const editor = createEditor();
    paste({
      editor,
      text: "## Example\n\n`<Widget>`\n\n```html\n<Widget>hello</Widget>\n![inline](data:image/png;base64,abc)\n```",
    });

    expect(editor.getHTML()).toContain("<h2>Example</h2>");
    expect(editor.getHTML()).toContain("<code>&lt;Widget&gt;</code>");
    expect(editor.getHTML()).toContain(
      '<code class="language-html">&lt;Widget&gt;hello&lt;/Widget&gt;',
    );
    expect(editor.getText()).toContain("![inline](data:image/png;base64,abc)");
  });

  it("clamps headings nested in blockquotes", () => {
    const editor = createEditor();
    paste({ editor, text: "> ###### Detail" });

    expect(editor.getHTML()).toContain("<blockquote><h3>Detail</h3></blockquote>");
  });

  it("still converts standalone Markdown images with the shared post schema", () => {
    const editor = new Editor({
      element: document.createElement("div"),
      extensions: [...getBaseExtensions({ type: "posts" }), PasteMarkdown],
    });
    editors.push(editor);
    paste({ editor, text: "## Title\n\n![alt](https://example.com/image.png)" });

    expect(editor.getJSON().content?.[1]).toMatchObject({
      type: "image",
      attrs: { src: "https://example.com/image.png", alt: "alt" },
    });
    expect(() => editor.state.doc.check()).not.toThrow();
  });
});
