// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import { shiftEnter } from "./shiftEnter";

const editors: Editor[] = [];

const makeEditor = (content: string) => {
  const editor = new Editor({
    content,
    element: document.createElement("div"),
    extensions: [...getBaseExtensions({ type: "messages" }), shiftEnter],
  });
  editors.push(editor);

  return editor;
};

const pressShiftEnter = (editor: Editor) =>
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key: "Enter",
      shiftKey: true,
    }),
  );

const countNodes = (content: JSONContent | undefined, type: string): number =>
  content
    ? (content.type === type ? 1 : 0) +
      (content.content ?? []).reduce((total, child) => total + countNodes(child, type), 0)
    : 0;

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

describe("shiftEnter", () => {
  it("splits the block inside a bullet list without adding a list item", () => {
    const editor = makeEditor("<ul><li><p>alpha</p></li></ul>");
    editor.commands.focus("end");

    pressShiftEnter(editor);

    const [list] = editor.getJSON().content ?? [];
    expect(countNodes(list, "listItem")).toBe(1);
    expect(countNodes(list, "paragraph")).toBe(2);
  });

  it("splits the block inside an ordered list without adding a list item", () => {
    const editor = makeEditor("<ol><li><p>alpha</p></li></ol>");
    editor.commands.focus("end");

    pressShiftEnter(editor);

    const [list] = editor.getJSON().content ?? [];
    expect(countNodes(list, "listItem")).toBe(1);
    expect(countNodes(list, "paragraph")).toBe(2);
  });

  it("splits a paragraph into a second paragraph instead of a hard break", () => {
    const editor = makeEditor("<p>alpha</p>");
    editor.commands.focus("end");

    pressShiftEnter(editor);

    expect(countNodes(editor.getJSON(), "paragraph")).toBe(2);
    expect(countNodes(editor.getJSON(), "hardBreak")).toBe(0);
  });

  it("inserts a newline inside a code block", () => {
    const editor = makeEditor("<pre><code>alpha</code></pre>");
    editor.commands.focus("end");

    pressShiftEnter(editor);

    const codeBlock = editor.state.doc.firstChild;
    expect(codeBlock?.type.name).toBe("codeBlock");
    expect(codeBlock?.textContent).toBe("alpha\n");
  });
});
