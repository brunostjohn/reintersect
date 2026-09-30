// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { Image, Quote } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vitest";
import { QuotePaste } from "./paste";

const SOURCE = { kind: "post", id: "post-1" } as const;
const ANCHOR = { exact: "Ship it", prefix: "", suffix: "", start: 0 };

const escapeAttribute = (value: unknown) => JSON.stringify(value).replaceAll('"', "&quot;");

const SECOND_SOURCE = { kind: "reply", id: "reply-2" } as const;
const SECOND_ANCHOR = { exact: "Hold the launch", prefix: "", suffix: "", start: 0 };

const stampedHtml = (body: string, source: unknown = SOURCE, anchor: unknown = ANCHOR) =>
  `<div data-rei-content="1" data-quote-source="${escapeAttribute(source)}" data-quote-anchor="${escapeAttribute(anchor)}">${body}</div>`;

const COPIED_HTML = stampedHtml("<p><strong>Ship it</strong></p><p>Second line</p>");
const COPIED_TEXT = "Ship it\nSecond line";

const editors: Editor[] = [];

const createEditor = (content: string) => {
  const editor = new Editor({
    element: document.createElement("div"),
    content,
    extensions: [StarterKit, Quote().baseNodeCreate(), Image, QuotePaste],
  });
  editors.push(editor);
  return editor;
};

interface PasteOptions {
  editor: Editor;
  html?: string;
  text?: string;
  plain?: boolean;
}

const paste = ({ editor, html = COPIED_HTML, text = COPIED_TEXT, plain = false }: PasteOptions) => {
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

const QUOTE_DOCUMENT_HTML = `<blockquote data-quote="" data-quote-source="${escapeAttribute(SOURCE)}" data-quote-anchor="${escapeAttribute(ANCHOR)}"><div class="rei-quote-body"><p>Ship it now</p></div></blockquote><p>After</p>`;

const dropAtEnd = (editor: Editor) => {
  const event = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", {
    value: { getData: () => "", files: [], types: [] },
  });
  editor.view.posAtCoords = () => ({ pos: editor.state.doc.content.size - 1, inside: -1 });
  editor.view.dom.dispatchEvent(event);
};

const containsQuote = (node: JSONContent): boolean =>
  node.type === "quote" || (node.content ?? []).some(containsQuote);

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const QUOTED_BLOCKS: JSONContent[] = [
  { type: "paragraph", content: [{ type: "text", text: "Ship it", marks: [{ type: "bold" }] }] },
  paragraph("Second line"),
];

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
});

describe("quote paste", () => {
  it("inserts a quote and a trailing paragraph into an empty document", () => {
    const editor = createEditor("<p></p>");

    paste({ editor });

    expect(editor.getJSON().content).toEqual([
      { type: "quote", attrs: { source: SOURCE, anchor: ANCHOR }, content: QUOTED_BLOCKS },
      { type: "paragraph" },
    ]);
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
    expect(editor.state.selection.$from.index(0)).toBe(1);
  });

  it("moves the cursor into the following paragraph without adding another", () => {
    const editor = createEditor("<p></p><p>After</p>");
    editor.commands.setTextSelection(1);

    paste({ editor });

    const content = editor.getJSON().content ?? [];
    expect(content.map(({ type }) => type)).toEqual(["quote", "paragraph"]);
    expect(content[1]).toEqual(paragraph("After"));
    expect(editor.state.selection.$from.parent.textContent).toBe("After");
    expect(editor.state.selection.$from.parentOffset).toBe(0);
  });

  it("inserts every quote of a copy holding several, in order", () => {
    const editor = createEditor("<p></p>");

    paste({
      editor,
      html: `${COPIED_HTML}${stampedHtml("<p>Hold the launch</p>", SECOND_SOURCE, SECOND_ANCHOR)}`,
    });

    expect(editor.getJSON().content).toEqual([
      { type: "quote", attrs: { source: SOURCE, anchor: ANCHOR }, content: QUOTED_BLOCKS },
      {
        type: "quote",
        attrs: { source: SECOND_SOURCE, anchor: SECOND_ANCHOR },
        content: [paragraph("Hold the launch")],
      },
      { type: "paragraph" },
    ]);
    expect(editor.state.selection.$from.index(0)).toBe(2);
  });

  it("pastes the words of several quotes inline in the middle of a sentence", () => {
    const editor = createEditor("<p>Before after</p>");
    editor.commands.setTextSelection(8);

    paste({
      editor,
      html: `${COPIED_HTML}${stampedHtml("<p>Hold the launch</p>", SECOND_SOURCE, SECOND_ANCHOR)}`,
    });

    expect(containsQuote(editor.getJSON())).toBe(false);
    expect(editor.getText()).toContain("Before Ship it");
    expect(editor.getText()).toContain("Hold the launchafter");
  });

  it("pastes inline in the middle of a sentence", () => {
    const editor = createEditor("<p>Before after</p>");
    editor.commands.setTextSelection(8);

    paste({ editor });

    expect(containsQuote(editor.getJSON())).toBe(false);
    expect(editor.getText()).toContain("Before Ship it");
  });

  it("pastes inline over a non-empty selection", () => {
    const editor = createEditor("<p>Replace me</p>");
    editor.commands.setTextSelection({ from: 1, to: 8 });

    paste({ editor });

    expect(containsQuote(editor.getJSON())).toBe(false);
    expect(editor.getText()).toContain("Ship it");
  });

  it("pastes inline inside a list item", () => {
    const editor = createEditor("<ul><li><p></p></li></ul>");
    editor.commands.setTextSelection(3);

    paste({ editor });

    expect(containsQuote(editor.getJSON())).toBe(false);
    expect(editor.getText()).toContain("Ship it");
  });

  it("pastes plain text without a quote", () => {
    const editor = createEditor("<p></p>");

    paste({ editor, plain: true });

    expect(containsQuote(editor.getJSON())).toBe(false);
    expect(editor.getText()).toContain("Ship it");
  });

  it("strips nested quotes and images from the quoted content", () => {
    const editor = createEditor("<p></p>");
    const nested = `<blockquote data-quote="" data-quote-source="${escapeAttribute({ kind: "reply", id: "reply-0" })}" data-quote-anchor="${escapeAttribute(ANCHOR)}"><div class="rei-quote-body"><p>Older</p></div></blockquote>`;

    paste({
      editor,
      html: stampedHtml(`${nested}<p>Kept</p><img src="https://example.com/a.png">`),
    });

    const [quote] = editor.getJSON().content ?? [];
    expect(quote?.type).toBe("quote");
    expect(quote?.content).toEqual([paragraph("Kept")]);
  });

  it("unwraps a copy holding only an image", () => {
    const editor = createEditor("<p></p>");

    paste({ editor, html: stampedHtml('<img src="https://example.com/a.png">'), text: "" });

    expect(containsQuote(editor.getJSON())).toBe(false);
    expect(editor.getJSON().content?.some(({ type }) => type === "image")).toBe(true);
  });

  it("pastes a partial copy from inside a quote inline without a new quote", () => {
    const source = createEditor(QUOTE_DOCUMENT_HTML);
    source.view.dispatch(
      source.state.tr.setSelection(TextSelection.create(source.state.doc, 2, 9)),
    );
    const { dom, text } = source.view.serializeForClipboard(source.state.selection.content());
    const editor = createEditor("<p></p>");

    paste({ editor, html: dom.innerHTML, text });

    expect(containsQuote(editor.getJSON())).toBe(false);
    expect(editor.getJSON().content).toEqual([paragraph("Ship it")]);
  });

  it("unwraps a copy running from inside a quote into the next paragraph", () => {
    const source = createEditor(QUOTE_DOCUMENT_HTML);
    source.view.dispatch(
      source.state.tr.setSelection(TextSelection.create(source.state.doc, 7, 21)),
    );
    const { dom, text } = source.view.serializeForClipboard(source.state.selection.content());
    const editor = createEditor("<p></p>");

    paste({ editor, html: dom.innerHTML, text });

    expect(containsQuote(editor.getJSON())).toBe(false);
    expect(editor.getText()).toContain("it now");
    expect(editor.getText()).toContain("After");
  });

  it("keeps a dragged quote intact when it is dropped", () => {
    const editor = createEditor(QUOTE_DOCUMENT_HTML);
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, 0)));
    const quote = editor.getJSON().content?.[0];
    editor.view.dragging = { slice: editor.state.selection.content(), move: true };

    dropAtEnd(editor);

    expect(editor.getJSON().content?.slice(0, 2)).toEqual([paragraph("After"), quote]);
    expect(quote).toMatchObject({ type: "quote", attrs: { source: SOURCE, anchor: ANCHOR } });
  });
});
