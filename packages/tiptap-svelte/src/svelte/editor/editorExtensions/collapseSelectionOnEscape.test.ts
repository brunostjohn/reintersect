// @vitest-environment jsdom

import type { Extensions, JSONContent } from "@tiptap/core";
import {
  File as Attachment,
  FilePlaceholder as UploadPlaceholder,
} from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { collapseSelectionOnEscape } from "./collapseSelectionOnEscape";

interface CreateEditorOptions {
  content?: JSONContent | string;
  extensions?: Extensions;
  onEmptyEscape?: () => boolean;
}

const editors: Editor[] = [];

const createEditor = ({
  content = "<p></p>",
  extensions = [],
  onEmptyEscape,
}: CreateEditorOptions = {}) => {
  const editor = new Editor({
    content,
    element: document.createElement("div"),
    extensions: [StarterKit, collapseSelectionOnEscape.configure({ onEmptyEscape }), ...extensions],
  });
  editors.push(editor);
  editor.commands.focus("end");

  return editor;
};

const pressEscape = (editor: Editor) => {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Escape" });
  editor.view.dom.dispatchEvent(event);
  return event;
};

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
});

describe("collapse selection on Escape", () => {
  it("invokes the empty-document callback and consumes Escape", () => {
    const onEmptyEscape = vi.fn(() => true);
    const editor = createEditor({ onEmptyEscape });

    const event = pressEscape(editor);

    expect(onEmptyEscape).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
  });

  it("does not invoke the callback for a non-empty document", () => {
    const onEmptyEscape = vi.fn(() => true);
    const editor = createEditor({ content: "<p>Message</p>", onEmptyEscape });

    const event = pressEscape(editor);

    expect(onEmptyEscape).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it.each([
    [
      "an attachment",
      { type: "file", attrs: { id: "file-1", title: "notes.txt", type: "text/plain", size: 12 } },
    ],
    [
      "an upload placeholder",
      {
        type: "filePlaceholder",
        attrs: { id: "upload-1", title: "notes.txt", type: "text/plain", size: 12 },
      },
    ],
  ])("does not invoke the callback for %s", (_label, node) => {
    const onEmptyEscape = vi.fn(() => true);
    const editor = createEditor({
      content: { type: "doc", content: [node, { type: "paragraph" }] },
      extensions: [Attachment, UploadPlaceholder],
      onEmptyEscape,
    });

    const event = pressEscape(editor);

    expect(onEmptyEscape).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it("collapses an existing text selection to its end", () => {
    const editor = createEditor({ content: "<p>Message</p>" });
    editor.commands.setTextSelection({ from: 2, to: 5 });

    const event = pressEscape(editor);

    expect(event.defaultPrevented).toBe(true);
    expect(editor.state.selection.from).toBe(5);
    expect(editor.state.selection.to).toBe(5);
  });

  it("falls through when the empty-document callback declines", () => {
    const onEmptyEscape = vi.fn(() => false);
    const editor = createEditor({ onEmptyEscape });

    const event = pressEscape(editor);

    expect(onEmptyEscape).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(false);
  });
});
