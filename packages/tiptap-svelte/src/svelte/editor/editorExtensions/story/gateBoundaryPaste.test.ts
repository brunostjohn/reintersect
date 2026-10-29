// @vitest-environment jsdom

import type { Editor } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { STORY_GATE_MARK, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  childStart,
  createGuardedEditor,
  destroyGuardedEditors,
  docJson,
  gatesOn,
  sectionBelow,
} from "./gateBoundaryFixtures";
import {
  CIRCLE_GATE,
  PAIR_GATE,
  paragraph,
  pasteHtml,
  privateSection,
  storyDocument,
} from "./storyEditorFixtures";

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));

vi.mock("svelte-sonner", () => ({ toast: { error: toastError } }));

const copiedFromSection = (text: string, gate = CIRCLE_GATE) =>
  `<p data-pm-slice='1 1 ${JSON.stringify([STORY_NODE.privateSection, { gate }])}'>${text}</p>`;

const copiedSectionBlocks = (...texts: ReadonlyArray<string>) =>
  `<section data-type="${STORY_NODE.privateSection}" data-story-gate="${CIRCLE_GATE}" data-pm-slice="2 2 []">${texts.map((text) => `<p>${text}</p>`).join("")}</section>`;

const paste = (editor: Editor, html: string) => pasteHtml({ editor, html });

const expectOneToast = () => {
  expect(toastError).toHaveBeenCalledTimes(1);
  expect(toastError).toHaveBeenCalledWith(
    m.editor_stories_private_text_stays(),
    expect.objectContaining({ id: expect.any(String) }),
  );
};

afterEach(() => {
  destroyGuardedEditors();
  toastError.mockClear();
});

describe("StoryGateBoundaryGuard paste", () => {
  it("keeps text copied from a section private when it lands in public text", () => {
    const editor = createGuardedEditor(sectionBelow());

    editor.commands.setTextSelection(9);
    paste(editor, copiedFromSection("X"));

    expect(editor.state.doc.child(1).textContent).toBe("aXb");
    expect(gatesOn(editor, 0)).toEqual([]);
    expect(gatesOn(editor, 1)).toEqual([CIRCLE_GATE]);
    expect(gatesOn(editor, 2)).toEqual([]);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("wraps blocks copied from a section in a new section with the same gate", () => {
    const editor = createGuardedEditor(sectionBelow());

    editor.commands.setTextSelection(9);
    paste(editor, copiedSectionBlocks("X", "Y"));

    const { doc } = editor.state;

    expect(doc.child(1).textContent).toBe("a");
    expect(doc.child(2).type.name).toBe(STORY_NODE.privateSection);
    expect(doc.child(2).attrs.gate).toBe(CIRCLE_GATE);
    expect(doc.child(2).childCount).toBe(2);
    expect(doc.child(2).textContent).toBe("XY");
    expect(doc.child(3).textContent).toBe("b");
    expect(toastError).not.toHaveBeenCalled();
  });

  it("narrows text pasted into a section with another gate", () => {
    const editor = createGuardedEditor(
      storyDocument(privateSection(PAIR_GATE, paragraph(textNode("pp")))),
    );

    editor.commands.setTextSelection(childStart(editor, 1) + 3);
    paste(editor, copiedFromSection("X"));

    const section = editor.state.doc.child(1);
    const pasted = section.child(0).child(1);

    expect(section.attrs.gate).toBe(PAIR_GATE);
    expect(section.textContent).toBe("pXp");
    expect(pasted.marks.filter((mark) => mark.type.name === STORY_GATE_MARK)).toHaveLength(1);
    expect(pasted.marks.find((mark) => mark.type.name === STORY_GATE_MARK)?.attrs.gate).toBe(
      CIRCLE_GATE,
    );
  });

  it("pastes content copied from a section back into it unchanged", () => {
    const editor = createGuardedEditor(sectionBelow());

    editor.commands.setTextSelection(14);
    paste(editor, copiedFromSection("X"));

    expect(editor.state.doc.child(2).textContent).toBe("XXX");
    expect(toastError).not.toHaveBeenCalled();
  });

  it("pastes plain content over a selection across a section edge where the selection started", () => {
    const editor = createGuardedEditor(sectionBelow());

    editor.commands.setTextSelection({ from: 9, to: 14 });
    paste(editor, "<p>Q</p>");

    const { doc } = editor.state;

    expect(doc.child(1).textContent).toBe("aQ");
    expect(doc.child(2).type.name).toBe(STORY_NODE.privateSection);
    expect(doc.child(2).textContent).toBe("X");
    expect(toastError).not.toHaveBeenCalled();
  });

  it.each([
    ["into text that can't carry a gate", 3, copiedFromSection("X")],
    ["of blocks into text that can't carry a gate", 3, copiedSectionBlocks("X", "Y")],
    ["whose section gate can't be read", 9, copiedFromSection("X", "nobody")],
  ])("refuses a paste %s and says why", (_label, caret, html) => {
    const editor = createGuardedEditor(sectionBelow());

    editor.commands.setTextSelection(caret);
    const before = docJson(editor);
    paste(editor, html);

    expect(docJson(editor)).toEqual(before);
    expectOneToast();
  });
});
