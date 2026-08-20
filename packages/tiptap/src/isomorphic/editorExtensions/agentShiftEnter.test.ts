// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import { agentShiftEnter } from "./agentShiftEnter";

const editors: Editor[] = [];

const makeEditor = (content: string) => {
  const editor = new Editor({
    content,
    element: document.createElement("div"),
    extensions: [...getBaseExtensions({ type: "agentPrompt" }), agentShiftEnter],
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

const countNodes = (content: JSONContent, type: string): number =>
  (content.type === type ? 1 : 0) +
  (content.content ?? []).reduce((total, child) => total + countNodes(child, type), 0);

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

describe("agentShiftEnter", () => {
  it("adds a new list item inside a bullet list", () => {
    const editor = makeEditor("<ul><li><p>alpha</p></li></ul>");
    editor.commands.focus("end");

    pressShiftEnter(editor);

    expect(countNodes(editor.getJSON(), "listItem")).toBe(2);
  });

  it("adds a new list item inside an ordered list", () => {
    const editor = makeEditor("<ol><li><p>alpha</p></li></ol>");
    editor.commands.focus("end");

    pressShiftEnter(editor);

    expect(countNodes(editor.getJSON(), "listItem")).toBe(2);
  });

  it("leaves a paragraph to the hard break so it stays a soft newline", () => {
    const editor = makeEditor("<p>alpha</p>");
    editor.commands.focus("end");

    pressShiftEnter(editor);

    expect(countNodes(editor.getJSON(), "paragraph")).toBe(1);
    expect(countNodes(editor.getJSON(), "hardBreak")).toBe(1);
  });
});
