// @vitest-environment jsdom

import { EditorIdExtension } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { expect, it, vi } from "vitest";
import { ignoreEnter } from "./ignoreEnter";
import { useSuggestionState } from "./suggestionState.svelte";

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
  const onIgnoredEnter = vi.fn();
  const editor = new Editor({
    content: "<p>Message</p>",
    element,
    extensions: [
      StarterKit,
      EditorIdExtension,
      ignoreEnter.configure({ onIgnoredEnter, shouldIgnoreEnter }),
    ],
  });

  try {
    editor.commands.focus("end");
    pressEnter(editor);
    expect(paragraphCount(editor)).toBe(1);
    expect(onIgnoredEnter).toHaveBeenCalledOnce();

    shouldIgnoreEnter.mockReturnValue(false);
    pressEnter(editor);
    expect(paragraphCount(editor)).toBe(2);
    expect(onIgnoredEnter).toHaveBeenCalledOnce();
  } finally {
    editor.destroy();
  }
});

it("leaves Enter to an open suggestion without running the callback", () => {
  const editorId = "title-editor";
  const suggestionId = `${editorId}-emojilist`;
  const suggestionState = useSuggestionState();
  const onIgnoredEnter = vi.fn();
  const editor = new Editor({
    content: "<p>Title</p>",
    element: document.createElement("div"),
    extensions: [
      StarterKit,
      EditorIdExtension.configure({ editorId }),
      ignoreEnter.configure({ onIgnoredEnter }),
    ],
  });
  suggestionState.attachSuggestion(suggestionId, true);

  try {
    editor.commands.focus("end");
    pressEnter(editor);

    expect(paragraphCount(editor)).toBe(2);
    expect(onIgnoredEnter).not.toHaveBeenCalled();
  } finally {
    suggestionState.detachSuggestion(suggestionId);
    editor.destroy();
  }
});
