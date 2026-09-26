// @vitest-environment jsdom

import { ExternalReference, makeExternalReferenceNode } from "@reintersect/tiptap/isomorphic";
import { Editor, Extension } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vitest";
import {
  addPendingReference,
  finishPendingReference,
  pendingReferenceKey,
  pendingReferencePlugin,
  swapReferenceTitle,
} from "./pendingReferences";

const attrs = {
  provider: "linear" as const,
  identifier: "REI-123",
  url: "https://linear.app/acme/issue/REI-123",
  title: null,
};

const PendingReferences = Extension.create({
  name: "pendingReferencesTest",
  addProseMirrorPlugins: () => [pendingReferencePlugin()],
});

const editors: Editor[] = [];

const setup = (content: object) => {
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [StarterKit, ExternalReference().baseNodeCreate(), PendingReferences],
    content,
  });
  editors.push(editor);

  const track = (from: number, to: number) => {
    const { tr } = editor.state;
    const token = addPendingReference(tr, { from, to });
    editor.view.dispatch(tr);
    return token;
  };

  return { editor, track };
};

const paragraph = (...content: object[]) => ({
  type: "doc",
  content: [{ type: "paragraph", content }],
});

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
});

describe("pending references", () => {
  it("hands the tracked range to the finisher and clears it", () => {
    const { editor, track } = setup(paragraph({ type: "text", text: "REI-123" }));
    const token = track(1, 8);
    const seen: Array<{ from: number; to: number; unchanged: boolean }> = [];

    finishPendingReference(editor.view, { token, apply: (_tr, pending) => seen.push(pending) });

    expect(seen).toEqual([{ from: 1, to: 8, unchanged: true }]);
    expect(pendingReferenceKey.getState(editor.state)?.find()).toHaveLength(0);
  });

  it("maps the range through edits before it and reports an edit inside it", () => {
    const { editor, track } = setup(paragraph({ type: "text", text: "REI-123" }));
    const token = track(1, 8);
    const seen: Array<{ from: number; to: number; unchanged: boolean }> = [];

    editor.commands.insertContentAt(1, "See ");
    editor.commands.insertContentAt(7, "x");
    finishPendingReference(editor.view, { token, apply: (_tr, pending) => seen.push(pending) });

    expect(seen).toEqual([{ from: 5, to: 13, unchanged: false }]);
  });

  it("does nothing once the range is gone", () => {
    const { editor, track } = setup(paragraph({ type: "text", text: "REI-123" }));
    const token = track(1, 8);

    editor.commands.deleteRange({ from: 1, to: 8 });

    expect(finishPendingReference(editor.view, { token })).toBeUndefined();
  });

  it("swaps a chip title outside the undo history", () => {
    const { editor, track } = setup(paragraph({ type: "text", text: "a" }));
    editor.commands.insertContentAt(2, makeExternalReferenceNode(attrs));
    const token = track(2, 3);

    swapReferenceTitle(editor.view, { token, attrs: { ...attrs, title: "Fix retries" } });

    expect(editor.state.doc.nodeAt(2)?.attrs.title).toBe("Fix retries");
    editor.commands.undo();
    expect(editor.state.doc.textContent).toBe("a");
  });

  it("leaves a chip that changed since the paste alone", () => {
    const { editor, track } = setup(paragraph({ type: "text", text: "a" }));
    editor.commands.insertContentAt(2, makeExternalReferenceNode(attrs));
    const token = track(2, 3);

    editor.view.dispatch(editor.state.tr.setNodeMarkup(2, undefined, { ...attrs, title: "Mine" }));
    swapReferenceTitle(editor.view, { token, attrs: { ...attrs, title: "Fix retries" } });

    expect(editor.state.doc.nodeAt(2)?.attrs.title).toBe("Mine");
  });
});
