// @vitest-environment jsdom

import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { expect, it, vi } from "vitest";
import { EditorIdExtension } from "@/isomorphic";
import { ignoreEnter } from "./ignoreEnter";

const pressEnter = (editor: Editor) => {
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter" }),
  );
};

const paragraphCount = (editor: Editor) =>
  editor.state.doc.content.content.filter((node) => node.type.name === "paragraph").length;

it("evaluates whether to ignore Enter for every keydown", () => {
  const element = document.createElement("div");
  const shouldIgnoreEnter = vi.fn(() => true);
  const editor = new Editor({
    content: "<p>Message</p>",
    element,
    extensions: [StarterKit, EditorIdExtension, ignoreEnter.configure({ shouldIgnoreEnter })],
  });

  try {
    editor.commands.focus("end");
    pressEnter(editor);
    expect(paragraphCount(editor)).toBe(1);

    shouldIgnoreEnter.mockReturnValue(false);
    pressEnter(editor);
    expect(paragraphCount(editor)).toBe(2);
  } finally {
    editor.destroy();
  }
});
