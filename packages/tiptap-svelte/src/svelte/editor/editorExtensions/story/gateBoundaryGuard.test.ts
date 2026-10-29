// @vitest-environment jsdom

import type { Editor } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { m } from "@reintersect/copy/messages";
import { textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  childStart,
  createGuardedEditor,
  destroyGuardedEditors,
  docJson,
  gatedText,
  gatesOn,
  marksOn,
  sectionBelow,
  twoLineSection,
} from "./gateBoundaryFixtures";
import { StoryGateBoundaryGuard, storyEditorGuards } from "./gateBoundaryGuard";
import { HiddenAnchors } from "./hiddenAnchors";
import {
  CIRCLE_GATE,
  PAIR_GATE,
  paragraph,
  privateSection,
  storyDocument,
  Y_SYNC_META,
} from "./storyEditorFixtures";

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));

vi.mock("svelte-sonner", () => ({ toast: { error: toastError } }));

type TransactionFor = (editor: Editor) => Transaction;

interface LiftRange {
  readonly from: number;
  readonly to: number;
}

const liftToDocument = (editor: Editor, { from, to }: LiftRange) => {
  const { doc, tr } = editor.state;
  const range = doc.resolve(from).blockRange(doc.resolve(to));

  if (range === null) return false;

  editor.view.dispatch(tr.lift(range, 0));

  return true;
};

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

describe("StoryGateBoundaryGuard transactions", () => {
  it("drops a delete from a public paragraph into the section and says why", () => {
    const editor = createGuardedEditor(sectionBelow());
    const before = docJson(editor);
    const publicText = childStart(editor, 1) + 1;
    const sectionText = childStart(editor, 2) + 2;

    editor.view.dispatch(editor.state.tr.delete(publicText + 1, sectionText + 1));

    expect(docJson(editor)).toEqual(before);
    expectOneToast();
  });

  it("drops dragging the new half of a split section paragraph out of the section", () => {
    const editor = createGuardedEditor(sectionBelow());
    const sectionPos = childStart(editor, 2);

    editor.commands.setTextSelection(sectionPos + 3);
    editor.commands.splitBlock();

    expect(editor.state.doc.child(2).childCount).toBe(2);
    expect(toastError).not.toHaveBeenCalled();

    const before = docJson(editor);
    const section = editor.state.doc.child(2);
    const newHalf = section.child(1);
    const newHalfPos = sectionPos + 1 + section.child(0).nodeSize;

    editor.view.dispatch(
      editor.state.tr
        .delete(newHalfPos, newHalfPos + newHalf.nodeSize)
        .insert(sectionPos, newHalf)
        .setMeta("uiEvent", "drop"),
    );

    expect(docJson(editor)).toEqual(before);
    expectOneToast();
  });

  it.each([
    ["lifting the first block out", 0, 0],
    ["unwrapping every block", 0, 4],
  ])("drops %s of a section", (_label, fromOffset, toOffset) => {
    const editor = createGuardedEditor(twoLineSection());
    const before = docJson(editor);
    const firstText = childStart(editor, 2) + 2;

    expect(liftToDocument(editor, { from: firstText + fromOffset, to: firstText + toOffset })).toBe(
      true,
    );
    expect(docJson(editor)).toEqual(before);
    expectOneToast();
  });

  it.each<[string, TransactionFor]>([
    [
      "removing a gate mark",
      (editor) =>
        editor.state.tr.removeMark(0, editor.state.doc.content.size, editor.schema.marks.gate),
    ],
    [
      "changing a gate mark",
      (editor) =>
        editor.state.tr.addMark(
          childStart(editor, 1) + 4,
          childStart(editor, 1) + 15,
          editor.schema.marks.gate.create({ gate: CIRCLE_GATE }),
        ),
    ],
  ])("drops %s", (_label, transaction) => {
    const editor = createGuardedEditor(gatedText());
    const before = docJson(editor);

    editor.view.dispatch(transaction(editor));

    expect(docJson(editor)).toEqual(before);
    expect(gatesOn(editor, 1)).toEqual([PAIR_GATE]);
    expectOneToast();
  });

  it.each<[string, TransactionFor]>([
    [
      "an attribute step",
      (editor) => editor.state.tr.setNodeAttribute(childStart(editor, 2), "gate", PAIR_GATE),
    ],
    [
      "a markup change",
      (editor) =>
        editor.state.tr.setNodeMarkup(childStart(editor, 2), undefined, {
          ...editor.state.doc.child(2).attrs,
          gate: PAIR_GATE,
        }),
    ],
  ])("drops changing a section's gate through %s", (_label, transaction) => {
    const editor = createGuardedEditor(sectionBelow());
    const before = docJson(editor);

    editor.view.dispatch(transaction(editor));

    expect(docJson(editor)).toEqual(before);
    expectOneToast();
  });

  it("lets a gate be added to public text", () => {
    const editor = createGuardedEditor(gatedText());

    editor.view.dispatch(
      editor.state.tr.addMark(
        childStart(editor, 1) + 1,
        childStart(editor, 1) + 4,
        editor.schema.marks.gate.create({ gate: PAIR_GATE }),
      ),
    );

    expect(gatesOn(editor, 0)).toEqual([PAIR_GATE]);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("lets the same delete through without a toast when it arrives through y-sync", () => {
    const editor = createGuardedEditor(sectionBelow());
    const publicText = childStart(editor, 1) + 1;
    const sectionText = childStart(editor, 2) + 2;

    editor.view.dispatch(
      editor.state.tr
        .delete(publicText + 1, sectionText + 1)
        .setMeta(Y_SYNC_META, { isChangeOrigin: true }),
    );

    expect(editor.state.doc.childCount).toBe(2);
    expect(editor.state.doc.child(1).textContent).toBe("aX");
    expect(toastError).not.toHaveBeenCalled();
  });

  it("lets a gate mark removal through when it arrives through collab undo", () => {
    const editor = createGuardedEditor(gatedText());

    editor.view.dispatch(
      editor.state.tr
        .removeMark(0, editor.state.doc.content.size, editor.schema.marks.gate)
        .setMeta(Y_SYNC_META, { isChangeOrigin: true, isUndoRedoOperation: true }),
    );

    expect(gatesOn(editor, 0)).toEqual([]);
    expect(gatesOn(editor, 1)).toEqual([]);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("lets ordinary typing through inside a section and in public text", () => {
    const editor = createGuardedEditor(sectionBelow());

    editor.view.dispatch(editor.state.tr.insertText("q", childStart(editor, 2) + 3));
    editor.view.dispatch(editor.state.tr.insertText("p", childStart(editor, 1) + 2));

    expect(editor.state.doc.child(1).textContent).toBe("apb");
    expect(editor.state.doc.child(2).textContent).toBe("XqX");
    expect(toastError).not.toHaveBeenCalled();
  });

  it("lets a whole section move to another place", () => {
    const editor = createGuardedEditor(
      storyDocument(
        paragraph(textNode("ab")),
        privateSection(CIRCLE_GATE, paragraph(textNode("XX"))),
        paragraph(textNode("cd")),
      ),
    );
    const sectionPos = childStart(editor, 2);
    const section = editor.state.doc.child(2);
    const tr = editor.state.tr.delete(sectionPos, sectionPos + section.nodeSize);

    editor.view.dispatch(
      tr.insert(tr.mapping.map(editor.state.doc.content.size), section).setMeta("uiEvent", "drop"),
    );

    expect(editor.state.doc.child(2).textContent).toBe("cd");
    expect(editor.state.doc.child(3).type.name).toBe(STORY_NODE.privateSection);
    expect(editor.state.doc.child(3).textContent).toBe("XX");
    expect(toastError).not.toHaveBeenCalled();
  });
});

describe("StoryGateBoundaryGuard formatting over gated text", () => {
  it("clears every mark except the gate", () => {
    const editor = createGuardedEditor(gatedText());

    editor
      .chain()
      .setTextSelection({ from: childStart(editor, 1) + 1, to: childStart(editor, 1) + 15 })
      .unsetAllMarks()
      .clearNodes()
      .run();

    expect(marksOn(editor, 1)).toEqual(["gate"]);
    expect(gatesOn(editor, 1)).toEqual([PAIR_GATE]);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("keeps section gates when clearing formatting inside a section", () => {
    const editor = createGuardedEditor(
      storyDocument(
        paragraph(textNode("ab")),
        privateSection(CIRCLE_GATE, paragraph(textNode("XX", [{ type: "bold" }]))),
      ),
    );

    editor
      .chain()
      .setTextSelection({ from: childStart(editor, 2) + 2, to: childStart(editor, 2) + 4 })
      .unsetAllMarks()
      .clearNodes()
      .run();

    expect(editor.state.doc.child(2).type.name).toBe(STORY_NODE.privateSection);
    expect(editor.state.doc.child(2).attrs.gate).toBe(CIRCLE_GATE);
    expect(editor.state.doc.child(2).child(0).child(0).marks).toEqual([]);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("lets gated text become inline code, which carries the gate", () => {
    const editor = createGuardedEditor(gatedText());

    editor.commands.setTextSelection({
      from: childStart(editor, 1) + 4,
      to: childStart(editor, 1) + 15,
    });
    editor.commands.toggleCode();

    expect(marksOn(editor, 1)).toEqual(["gate", "code"]);
    expect(gatesOn(editor, 1)).toEqual([PAIR_GATE]);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("refuses turning gated text into a code block, which can't carry a gate", () => {
    const editor = createGuardedEditor(gatedText());

    editor.commands.setTextSelection({
      from: childStart(editor, 1) + 4,
      to: childStart(editor, 1) + 15,
    });
    const before = docJson(editor);

    editor.commands.toggleCodeBlock();

    expect(docJson(editor)).toEqual(before);
    expect(gatesOn(editor, 1)).toEqual([PAIR_GATE]);
    expectOneToast();
  });
});

describe("storyEditorGuards", () => {
  it("lists the gate boundary guard when it is installed", () => {
    const editor = createGuardedEditor(storyDocument(paragraph()), [
      StoryGateBoundaryGuard,
      HiddenAnchors,
    ]);

    expect(storyEditorGuards(editor)).toEqual(["hiddenAnchors@1", "storyGateBoundaryGuard@1"]);
  });

  it("omits the gate boundary guard when it is not installed", () => {
    const editor = createGuardedEditor(storyDocument(paragraph()), [HiddenAnchors]);

    expect(storyEditorGuards(editor)).toEqual(["hiddenAnchors@1"]);
  });
});
