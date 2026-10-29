// @vitest-environment jsdom

import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { Fragment, Slice } from "@tiptap/pm/model";
import { afterEach, describe, expect, it } from "vitest";
import {
  createStoryEditor,
  cutHtml,
  dragSlice,
  paragraph,
  pasteHtml,
  provenanceMark,
  storyDocument,
  Y_SYNC_META,
} from "./storyEditorFixtures";
import { StripLocalProvenance } from "./stripLocalProvenance";

const editors: Editor[] = [];

const createEditor = () => {
  const editor = createStoryEditor({
    content: storyDocument(
      paragraph(textNode("We "), textNode("shipped on Friday", [provenanceMark()]), textNode(".")),
    ),
    extensions: [StripLocalProvenance],
  });

  editors.push(editor);

  return editor;
};

const citedRunStart = (editor: Editor) => editor.state.doc.child(0).nodeSize + 1 + "We ".length;

const citedTexts = (block: Node) =>
  block.children.map((child) => [
    child.text,
    child.marks.some((mark) => mark.type.name === "provenance"),
  ]);

const citedSlice = (editor: Editor, text: string) =>
  editor.schema.text(text, [editor.schema.marks.provenance.create(provenanceMark().attrs)]);

afterEach(() => {
  for (const editor of editors.splice(0)) {
    editor.destroy();
  }
});

describe("StripLocalProvenance", () => {
  it("types plain text inside a cited sentence and keeps the citation around it", () => {
    const editor = createEditor();

    editor.commands.setTextSelection(citedRunStart(editor) + "shipped".length);
    editor.view.dispatch(editor.state.tr.insertText(" it"));

    expect(citedTexts(editor.state.doc.child(1))).toEqual([
      ["We ", false],
      ["shipped", true],
      [" it", false],
      [" on Friday", true],
      [".", false],
    ]);
  });

  it("strips citations from text a person inserts", () => {
    const editor = createEditor();

    editor.view.dispatch(
      editor.state.tr.insert(citedRunStart(editor), citedSlice(editor, "Then ")),
    );

    expect(citedTexts(editor.state.doc.child(1))).toEqual([
      ["We Then ", false],
      ["shipped on Friday", true],
      [".", false],
    ]);
  });

  it("keeps citations that arrive through Yjs", () => {
    const editor = createEditor();

    editor.view.dispatch(
      editor.state.tr
        .insert(citedRunStart(editor), citedSlice(editor, "Then "))
        .setMeta(Y_SYNC_META, { isChangeOrigin: true }),
    );

    expect(citedTexts(editor.state.doc.child(1))[1]).toEqual(["Then shipped on Friday", true]);
  });

  it("keeps the citation on both halves of a split sentence", () => {
    const editor = createEditor();

    editor.commands.setTextSelection(citedRunStart(editor) + "shipped".length);
    editor.commands.splitBlock();

    expect(citedTexts(editor.state.doc.child(1))).toEqual([
      ["We ", false],
      ["shipped", true],
    ]);
    expect(citedTexts(editor.state.doc.child(2))).toEqual([
      [" on Friday", true],
      [".", false],
    ]);
  });

  it("keeps the citation on a cited passage dragged elsewhere in the story", () => {
    const editor = createEditor();
    const from = citedRunStart(editor);
    const to = from + "shipped on Friday".length;
    const slice = editor.state.doc.slice(from, to);
    const end = editor.state.doc.child(1).nodeSize + editor.state.doc.child(0).nodeSize - 1;

    const target = end - (to - from);

    dragSlice(editor, slice);
    editor.view.dispatch(
      editor.state.tr.delete(from, to).replace(target, target, slice).setMeta("uiEvent", "drop"),
    );

    expect(citedTexts(editor.state.doc.child(1))).toEqual([
      ["We .", false],
      ["shipped on Friday", true],
    ]);
  });

  it("keeps the citation when cited text is cut and pasted inside the story", () => {
    const editor = createEditor();
    const from = citedRunStart(editor);

    editor.commands.setTextSelection({ from, to: from + "shipped on Friday".length });
    const html = cutHtml(editor);
    editor.commands.setTextSelection(editor.state.doc.child(0).nodeSize + 1);
    pasteHtml({ editor, html });

    expect(citedTexts(editor.state.doc.child(1))).toEqual([
      ["shipped on Friday", true],
      ["We .", false],
    ]);
  });

  it("strips citations from external text pasted into the story", () => {
    const editor = createEditor();
    const from = citedRunStart(editor);

    editor.commands.setTextSelection({ from, to: from + "shipped".length });
    cutHtml(editor);
    editor.commands.setTextSelection(editor.state.doc.child(0).nodeSize + 1);
    pasteHtml({
      editor,
      html: `<p><span data-provenance="" data-provenance-sources='${JSON.stringify(provenanceMark().attrs.sources)}'>Copied</span></p>`,
    });

    expect(citedTexts(editor.state.doc.child(1))[0]).toEqual(["CopiedWe ", false]);
  });

  it("strips citations from text dropped in from outside the story", () => {
    const editor = createEditor();
    const at = citedRunStart(editor);
    const dropped = new Slice(Fragment.from(citedSlice(editor, "Then ")), 0, 0);

    editor.view.someProp("transformPasted", (transform) => {
      transform(dropped, editor.view, false);
    });
    editor.view.dispatch(editor.state.tr.replace(at, at, dropped).setMeta("uiEvent", "drop"));

    expect(citedTexts(editor.state.doc.child(1))[0]).toEqual(["We Then ", false]);
  });

  it("waits for a composition to end before stripping what it typed", () => {
    const editor = createEditor();
    const at = citedRunStart(editor) + "shipped".length;

    editor.view.dispatch(editor.state.tr.insertText("x", at).setMeta("composition", 1));

    expect(citedTexts(editor.state.doc.child(1))[1]).toEqual(["shippedx on Friday", true]);

    editor.commands.setTextSelection(at + 1);

    expect(citedTexts(editor.state.doc.child(1))).toEqual([
      ["We ", false],
      ["shipped", true],
      ["x", false],
      [" on Friday", true],
      [".", false],
    ]);
  });
});
