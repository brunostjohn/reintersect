// @vitest-environment jsdom

import { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it } from "vitest";
import { richTextStarterKit } from "./starterKits";

const editors: Editor[] = [];

const createEditor = (content: string) => {
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [richTextStarterKit()],
    content,
    injectCSS: false,
  });
  editors.push(editor);
  return editor;
};

const pressBackspace = (editor: Editor) =>
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Backspace" }),
  );

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
});

describe("separator keyboard selection", () => {
  it("selects the separator from the empty paragraph below and deletes it on the next Backspace", () => {
    const editor = createEditor("<p>Before</p><hr><p></p>");
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);

    pressBackspace(editor);

    expect(editor.state.selection).toBeInstanceOf(NodeSelection);
    expect(editor.view.dom.querySelector("hr.ProseMirror-selectednode")).not.toBeNull();

    pressBackspace(editor);

    expect(editor.view.dom.querySelector("hr")).toBeNull();
    expect(editor.state.doc.textContent).toBe("Before");
  });

  it("deletes the separator at the start of a populated paragraph without removing text", () => {
    const editor = createEditor("<p>Before</p><hr><p>After</p>");
    editor.commands.setTextSelection(10);

    pressBackspace(editor);

    expect(editor.view.dom.querySelector("hr")).toBeNull();
    expect(editor.state.doc.textContent).toBe("BeforeAfter");
  });

  it("marks a directly selected separator for the same visual indicator", () => {
    const editor = createEditor("<p>Before</p><hr><p>After</p>");
    editor.commands.setNodeSelection(8);

    expect(editor.view.dom.querySelector("hr.ProseMirror-selectednode")).not.toBeNull();
  });
});
