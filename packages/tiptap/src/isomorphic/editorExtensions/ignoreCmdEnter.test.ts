// @vitest-environment jsdom

import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { expect, it } from "vitest";
import { ignoreCmdEnter } from "./ignoreCmdEnter";

const pressModEnter = (editor: Editor, modifier: "metaKey" | "ctrlKey") => {
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key: "Enter",
      [modifier]: true,
    }),
  );
};

const hardBreakCount = (editor: Editor) => {
  let count = 0;
  editor.state.doc.descendants((node) => {
    if (node.type.name === "hardBreak") count += 1;
  });

  return count;
};

it.each([["metaKey"], ["ctrlKey"]] as const)(
  "swallows %s+Enter instead of inserting a hard break",
  (modifier) => {
    const editor = new Editor({
      content: "<p>Reply</p>",
      element: document.createElement("div"),
      extensions: [StarterKit, ignoreCmdEnter],
    });

    try {
      editor.commands.focus("end");
      pressModEnter(editor, modifier);

      expect(hardBreakCount(editor)).toBe(0);
      expect(editor.getText()).toBe("Reply");
    } finally {
      editor.destroy();
    }
  },
);
