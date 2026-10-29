// @vitest-environment jsdom

import type { Editor } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, Slice } from "@tiptap/pm/model";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dropAcrossBoundary } from "./gateBoundaryDrop";
import {
  childStart,
  createGuardedEditor,
  destroyGuardedEditors,
  docJson,
  gatesOn,
  sectionBelow,
  twoLineSection,
} from "./gateBoundaryFixtures";
import { CIRCLE_GATE, PAIR_GATE, paragraph, privateSection } from "./storyEditorFixtures";

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));

vi.mock("svelte-sonner", () => ({ toast: { error: toastError } }));

const sectionText = (editor: Editor, from: number, to: number) =>
  editor.state.doc.slice(childStart(editor, 2) + from, childStart(editor, 2) + to, true);

const foreignSection = (editor: Editor, text: string) =>
  new Slice(
    Fragment.from(editor.schema.nodeFromJSON(privateSection(PAIR_GATE, paragraph(textNode(text))))),
    2,
    2,
  );

afterEach(() => {
  destroyGuardedEditors();
  toastError.mockClear();
});

describe("StoryGateBoundaryGuard drop", () => {
  it("keeps text Option-dragged out of a section private when it lands in public text", () => {
    const editor = createGuardedEditor(sectionBelow());

    expect(dropAcrossBoundary(editor.view, { slice: sectionText(editor, 2, 3), at: 9 })).toBe(true);
    expect(editor.state.doc.child(1).textContent).toBe("aXb");
    expect(gatesOn(editor, 0)).toEqual([]);
    expect(gatesOn(editor, 1)).toEqual([CIRCLE_GATE]);
    expect(gatesOn(editor, 2)).toEqual([]);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("wraps blocks copied out of a section in a new section with the same gate", () => {
    const editor = createGuardedEditor(twoLineSection());

    expect(dropAcrossBoundary(editor.view, { slice: sectionText(editor, 2, 8), at: 9 })).toBe(true);

    const { doc } = editor.state;

    expect(doc.child(1).textContent).toBe("a");
    expect(doc.child(2).type.name).toBe(STORY_NODE.privateSection);
    expect(doc.child(2).attrs.gate).toBe(CIRCLE_GATE);
    expect(doc.child(2).textContent).toBe("XXYY");
    expect(doc.child(3).textContent).toBe("b");
  });

  it("keeps private text dropped in from another story under its own gate", () => {
    const editor = createGuardedEditor(sectionBelow());

    expect(dropAcrossBoundary(editor.view, { slice: foreignSection(editor, "Q"), at: 9 })).toBe(
      true,
    );
    expect(editor.state.doc.child(1).textContent).toBe("aQb");
    expect(gatesOn(editor, 1)).toEqual([PAIR_GATE]);
  });

  it("leaves a drop inside the section it came from to the editor", () => {
    const editor = createGuardedEditor(sectionBelow());
    const before = docJson(editor);

    expect(
      dropAcrossBoundary(editor.view, {
        slice: sectionText(editor, 2, 3),
        at: childStart(editor, 2) + 3,
      }),
    ).toBe(false);
    expect(docJson(editor)).toEqual(before);
  });

  it("refuses a drop into text that can't carry a gate and says why", () => {
    const editor = createGuardedEditor(sectionBelow());
    const before = docJson(editor);

    expect(dropAcrossBoundary(editor.view, { slice: sectionText(editor, 2, 3), at: 3 })).toBe(true);
    expect(docJson(editor)).toEqual(before);
    expect(toastError).toHaveBeenCalledWith(
      m.editor_stories_private_text_stays(),
      expect.objectContaining({ id: expect.any(String) }),
    );
  });
});
