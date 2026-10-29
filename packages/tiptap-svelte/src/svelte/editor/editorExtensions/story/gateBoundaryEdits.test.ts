// @vitest-environment jsdom

import type { Editor } from "@tiptap/core";
import { textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  childStart,
  createGuardedEditor,
  destroyGuardedEditors,
  docJson,
  sectionAbove,
  sectionBelow,
} from "./gateBoundaryFixtures";
import {
  CIRCLE_GATE,
  paragraph,
  pressKey,
  privateSection,
  storyDocument,
} from "./storyEditorFixtures";

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));

vi.mock("svelte-sonner", () => ({ toast: { error: toastError } }));

const typeCharacter = (editor: Editor, character: string) => {
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keypress", {
      bubbles: true,
      cancelable: true,
      key: character,
      charCode: character.charCodeAt(0),
    }),
  );
};

const cut = (editor: Editor) => {
  const formats = new Map<string, string>();
  const event = new Event("cut", { bubbles: true, cancelable: true });

  Object.defineProperty(event, "clipboardData", {
    value: {
      clearData: () => formats.clear(),
      setData: (type: string, value: string) => formats.set(type, value),
      getData: (type: string) => formats.get(type) ?? "",
    },
  });
  editor.view.dom.dispatchEvent(event);

  return { event, formats };
};

interface KeptSides {
  readonly publicText: string;
  readonly sectionText: string;
}

const expectBothSidesKept = (editor: Editor, { publicText, sectionText }: KeptSides) => {
  const { doc } = editor.state;

  expect(doc.childCount).toBe(3);
  expect(doc.child(1).textContent).toBe(publicText);
  expect(doc.child(2).type.name).toBe(STORY_NODE.privateSection);
  expect(doc.child(2).attrs.gate).toBe(CIRCLE_GATE);
  expect(doc.child(2).textContent).toBe(sectionText);
};

afterEach(() => {
  destroyGuardedEditors();
  toastError.mockClear();
});

describe("StoryGateBoundaryGuard keys", () => {
  it.each([
    ["Backspace at the start of a section's first block", sectionBelow, 13, "Backspace", 10],
    ["Delete at the end of the block before a section", sectionBelow, 10, "Delete", 13],
    ["Delete at the end of a section's last block", sectionAbove, 11, "Delete", 14],
    ["Backspace at the start of the block after a section", sectionAbove, 14, "Backspace", 11],
  ])("moves the caret across the edge on %s", (_label, content, caret, key, target) => {
    const editor = createGuardedEditor(content());

    editor.commands.setTextSelection(caret);
    const before = docJson(editor);
    const event = pressKey(editor, key);

    expect(event.defaultPrevented).toBe(true);
    expect(docJson(editor)).toEqual(before);
    expect(editor.state.selection.head).toBe(target);
    expect(toastError).not.toHaveBeenCalled();
  });

  it.each(["Backspace", "Delete"])(
    "deletes each side of a selection across a section edge with %s",
    (key) => {
      const editor = createGuardedEditor(sectionBelow());

      editor.commands.setTextSelection({ from: 9, to: 14 });
      pressKey(editor, key);

      expectBothSidesKept(editor, { publicText: "a", sectionText: "X" });
      expect(editor.state.selection.head).toBe(9);
      expect(toastError).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["public text when it started there", { from: 9, to: 14 }, "aq", "X"],
    ["the section when it started there", { from: 14, to: 9 }, "a", "qX"],
  ])(
    "types over a selection across a section edge into %s",
    (_label, range, publicText, sectionText) => {
      const editor = createGuardedEditor(sectionBelow());

      editor.commands.setTextSelection(range);
      typeCharacter(editor, "q");

      expectBothSidesKept(editor, { publicText, sectionText });
      expect(toastError).not.toHaveBeenCalled();
    },
  );

  it("leaves a section on Enter in its empty last line", () => {
    const editor = createGuardedEditor(
      storyDocument(
        paragraph(textNode("ab")),
        privateSection(CIRCLE_GATE, paragraph(textNode("XX")), paragraph()),
      ),
    );

    editor.commands.setTextSelection(childStart(editor, 2) + 6);
    pressKey(editor, "Enter");

    const { doc, selection } = editor.state;

    expect(doc.child(2).childCount).toBe(1);
    expect(doc.child(2).textContent).toBe("XX");
    expect(doc.child(3).type.name).toBe("paragraph");
    expect(doc.child(3).textContent).toBe("");
    expect(selection.head).toBe(childStart(editor, 3) + 1);
  });
});

describe("StoryGateBoundaryGuard cut", () => {
  it("copies a selection across a section edge and deletes each side separately", () => {
    const editor = createGuardedEditor(sectionBelow());

    editor.commands.setTextSelection({ from: 9, to: 14 });
    const { event, formats } = cut(editor);

    expect(event.defaultPrevented).toBe(true);
    expect(formats.get("text/plain")).toContain("b");
    expect(formats.get("text/plain")).toContain("X");
    expect(formats.get("text/html")).toContain(STORY_NODE.privateSection);
    expectBothSidesKept(editor, { publicText: "a", sectionText: "X" });
    expect(editor.state.selection.head).toBe(9);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("leaves a cut inside one context to ProseMirror", () => {
    const editor = createGuardedEditor(sectionBelow());

    editor.commands.setTextSelection({ from: 13, to: 14 });
    cut(editor);

    expect(editor.state.doc.child(2).textContent).toBe("X");
    expect(toastError).not.toHaveBeenCalled();
  });
});

describe("StoryGateBoundaryGuard composition", () => {
  it("splits a selection across a section edge before a composition starts", () => {
    const editor = createGuardedEditor(sectionBelow());

    editor.commands.setTextSelection({ from: 9, to: 14 });
    editor.view.dom.dispatchEvent(new Event("compositionstart", { bubbles: true }));

    expectBothSidesKept(editor, { publicText: "a", sectionText: "X" });
    expect(editor.state.selection.empty).toBe(true);
    expect(editor.state.selection.head).toBe(9);
    expect(toastError).not.toHaveBeenCalled();
  });
});
