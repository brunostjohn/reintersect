// @vitest-environment jsdom

import { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vitest";
import { Mention } from "./extension";

const editors: Array<{ editor: Editor; element: HTMLElement }> = [];

const createEditor = () => {
  const element = document.createElement("div");
  document.body.appendChild(element);
  const editor = new Editor({
    element,
    extensions: [StarterKit, Mention().baseNodeCreate()],
    content: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Before " },
            {
              type: "mention",
              attrs: { id: "member-1", itemType: "person", text: "Ada" },
            },
            { type: "text", text: " after" },
          ],
        },
      ],
    },
  });
  editors.push({ editor, element });

  let mentionPos = -1;
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== "mention") return true;
    mentionPos = pos;
    return false;
  });
  if (mentionPos < 0) throw new Error("mention not found");

  return { editor, mentionPos };
};

const pressBackspace = (editor: Editor) => {
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Backspace" }),
  );
};

const mentionCount = (editor: Editor) => {
  let count = 0;
  editor.state.doc.descendants((node) => {
    if (node.type.name === "mention") count += 1;
  });
  return count;
};

afterEach(() => {
  for (const { editor, element } of editors.splice(0)) {
    editor.destroy();
    element.remove();
  }
});

describe("Mention Backspace", () => {
  it("selects an adjacent mention before deleting it", () => {
    const { editor, mentionPos } = createEditor();
    const originalContent = editor.getJSON();
    editor.commands.setTextSelection(mentionPos + 1);

    pressBackspace(editor);

    expect(editor.getJSON()).toEqual(originalContent);
    expect(editor.state.selection).toBeInstanceOf(NodeSelection);
    expect(editor.state.selection.from).toBe(mentionPos);
    expect((editor.state.selection as NodeSelection).node.type.name).toBe("mention");

    pressBackspace(editor);

    expect(mentionCount(editor)).toBe(0);
    expect(editor.state.doc.textContent).toBe("Before  after");
  });
});
