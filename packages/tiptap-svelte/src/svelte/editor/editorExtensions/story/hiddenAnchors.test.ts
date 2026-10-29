// @vitest-environment jsdom

import type { Editor, JSONContent } from "@tiptap/core";
import type { Slice } from "@tiptap/pm/model";
import { textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { GapCursor } from "@tiptap/pm/gapcursor";
import { NodeSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it } from "vitest";
import { HiddenAnchors } from "./hiddenAnchors";
import {
  ANCHOR_ID,
  anchorsIn,
  createStoryEditor,
  hiddenBlock,
  hiddenInline,
  OTHER_ANCHOR_ID,
  paragraph,
  pasteHtml,
  pressKey,
  storyDocument,
  Y_SYNC_META,
} from "./storyEditorFixtures";

const THIRD_ANCHOR_ID = "0123456789abcdefghijkl";

const editors: Editor[] = [];

const createEditor = (content: JSONContent) => {
  const editor = createStoryEditor({ content, extensions: [HiddenAnchors] });

  editors.push(editor);

  return editor;
};

const inlineDocument = () =>
  storyDocument(paragraph(textNode("ab"), hiddenInline(), textNode("cd")));

const blockDocument = () =>
  storyDocument(paragraph(textNode("abc")), hiddenBlock(), paragraph(textNode("def")));

const liveBlock = (): JSONContent => ({ type: STORY_NODE.live, attrs: { kind: "decisions" } });

const firstAnchorPos = (editor: Editor) => anchorsIn(editor.state.doc)[0].pos;

const pastedThroughPlugins = (editor: Editor, slice: Slice) =>
  editor.state.plugins.reduce(
    (current, plugin) =>
      plugin.props.transformPasted?.call(plugin, current, editor.view, false) ?? current,
    slice,
  );

afterEach(() => {
  for (const editor of editors.splice(0)) {
    editor.destroy();
  }
});

describe("HiddenAnchors arrow keys", () => {
  it("moves past an inline anchor and the next visible character", () => {
    const editor = createEditor(inlineDocument());
    const anchor = firstAnchorPos(editor);

    editor.commands.setTextSelection(anchor);
    const event = pressKey(editor, "ArrowRight");

    expect(event.defaultPrevented).toBe(true);
    expect(editor.state.selection.head).toBe(anchor + 2);
  });

  it("jumps past an inline anchor it would land beside", () => {
    const editor = createEditor(inlineDocument());
    const anchor = firstAnchorPos(editor);

    editor.commands.setTextSelection(anchor - 1);
    pressKey(editor, "ArrowRight");

    expect(editor.state.selection.head).toBe(anchor + 1);
  });

  it("skips an inline anchor moving left", () => {
    const editor = createEditor(inlineDocument());
    const anchor = firstAnchorPos(editor);

    editor.commands.setTextSelection(anchor + 1);
    pressKey(editor, "ArrowLeft");

    expect(editor.state.selection.head).toBe(anchor - 1);
  });

  it("crosses a hidden block between paragraphs in both directions", () => {
    const editor = createEditor(blockDocument());
    const block = firstAnchorPos(editor);

    editor.commands.setTextSelection(block - 1);
    pressKey(editor, "ArrowRight");

    expect(editor.state.selection.head).toBe(block + 2);

    pressKey(editor, "ArrowLeft");

    expect(editor.state.selection.head).toBe(block - 1);
  });

  it("never rests a gap cursor on both sides of a hidden block", () => {
    const editor = createEditor(
      storyDocument(paragraph(textNode("x")), liveBlock(), hiddenBlock(), liveBlock()),
    );
    const block = firstAnchorPos(editor);

    editor.view.dispatch(
      editor.state.tr.setSelection(new GapCursor(editor.state.doc.resolve(block))),
    );
    pressKey(editor, "ArrowDown");

    expect(editor.state.selection).toBeInstanceOf(NodeSelection);
    expect(editor.state.selection.from).toBe(block + 1);
  });
});

describe("HiddenAnchors clipboard", () => {
  it("strips anchors from copied content", () => {
    const editor = createEditor(
      storyDocument(
        paragraph(textNode("ab"), hiddenInline(), textNode("cd")),
        hiddenBlock(OTHER_ANCHOR_ID),
        paragraph(textNode("ef")),
      ),
    );
    const { doc } = editor.state;
    const { dom, slice } = editor.view.serializeForClipboard(
      doc.slice(doc.child(0).nodeSize, doc.content.size),
    );

    expect(dom.querySelector(`[data-type="${STORY_NODE.hiddenInline}"]`)).toBeNull();
    expect(dom.querySelector(`[data-type="${STORY_NODE.hiddenBlock}"]`)).toBeNull();
    expect(anchorsIn(slice.content)).toEqual([]);
    expect(slice.content.textBetween(0, slice.content.size, "\n")).toBe("abcd\nef");
  });

  it("inserts no anchors when pasting HTML that contains them", () => {
    const editor = createEditor(storyDocument(paragraph()));

    editor.commands.setTextSelection(editor.state.doc.child(0).nodeSize + 1);
    pasteHtml({
      editor,
      html:
        `<p>x<span data-type="${STORY_NODE.hiddenInline}" data-id="${ANCHOR_ID}"></span>y</p>` +
        `<div data-type="${STORY_NODE.hiddenBlock}" data-id="${OTHER_ANCHOR_ID}"></div><p>z</p>`,
    });

    expect(anchorsIn(editor.state.doc)).toEqual([]);
    expect(editor.state.doc.textBetween(0, editor.state.doc.content.size, "\n")).toContain("xy");
  });

  it("strips anchors from pasted and dropped slices", () => {
    const editor = createEditor(inlineDocument());
    const { doc } = editor.state;
    const pasted = pastedThroughPlugins(editor, doc.slice(doc.child(0).nodeSize, doc.content.size));

    expect(anchorsIn(pasted.content)).toEqual([]);
    expect(pasted.content.textBetween(0, pasted.content.size)).toBe("abcd");
  });
});

describe("HiddenAnchors deletion", () => {
  it("keeps an inline anchor when a range spanning it is deleted", () => {
    const editor = createEditor(inlineDocument());
    const anchor = firstAnchorPos(editor);

    editor.commands.setTextSelection({ from: anchor - 1, to: anchor + 2 });
    editor.commands.deleteSelection();

    expect(editor.state.doc.child(1).textContent).toBe("ad");
    expect(anchorsIn(editor.state.doc)).toEqual([
      { id: ANCHOR_ID, type: STORY_NODE.hiddenInline, pos: anchor - 1 },
    ]);
  });

  it("keeps several anchors in their order", () => {
    const editor = createEditor(
      storyDocument(
        paragraph(
          textNode("a"),
          hiddenInline(),
          textNode("b"),
          hiddenInline(OTHER_ANCHOR_ID),
          textNode("c"),
        ),
      ),
    );
    const contentStart = editor.state.doc.child(0).nodeSize + 1;

    editor.commands.setTextSelection({ from: contentStart, to: contentStart + 5 });
    editor.commands.deleteSelection();

    expect(editor.state.doc.child(1).textContent).toBe("");
    expect(anchorsIn(editor.state.doc).map(({ id }) => id)).toEqual([ANCHOR_ID, OTHER_ANCHOR_ID]);
  });

  it("keeps a hidden block when a range across it is deleted", () => {
    const editor = createEditor(blockDocument());
    const block = firstAnchorPos(editor);

    editor.commands.setTextSelection({ from: block - 3, to: block + 3 });
    editor.commands.deleteSelection();

    expect(editor.state.doc.child(1).textContent).toBe("aef");
    expect(editor.state.doc.child(2).type.name).toBe(STORY_NODE.hiddenBlock);
    expect(anchorsIn(editor.state.doc).map(({ id }) => id)).toEqual([ANCHOR_ID]);
  });

  it("puts several hidden blocks a range removed back in their order", () => {
    const editor = createEditor(
      storyDocument(
        paragraph(textNode("abc")),
        hiddenBlock(),
        hiddenBlock(OTHER_ANCHOR_ID),
        paragraph(textNode("def")),
      ),
    );
    const block = firstAnchorPos(editor);

    editor.commands.setTextSelection({ from: block - 3, to: block + 4 });
    editor.commands.deleteSelection();

    expect(editor.state.doc.child(1).textContent).toBe("aef");
    expect(anchorsIn(editor.state.doc).map(({ id, type }) => [id, type])).toEqual([
      [ANCHOR_ID, STORY_NODE.hiddenBlock],
      [OTHER_ANCHOR_ID, STORY_NODE.hiddenBlock],
    ]);
  });

  it("puts a hidden block back before the paragraph that still holds a later inline anchor", () => {
    const editor = createEditor(
      storyDocument(
        paragraph(textNode("abc")),
        hiddenBlock(),
        paragraph(textNode("de"), hiddenInline(OTHER_ANCHOR_ID), textNode("fg")),
      ),
    );
    const block = firstAnchorPos(editor);

    editor.commands.setTextSelection({ from: block - 3, to: block + 3 });
    editor.commands.deleteSelection();

    expect(editor.state.doc.child(1).type.name).toBe(STORY_NODE.hiddenBlock);
    expect(editor.state.doc.child(2).textContent).toBe("aefg");
    expect(anchorsIn(editor.state.doc).map(({ id }) => id)).toEqual([ANCHOR_ID, OTHER_ANCHOR_ID]);
  });

  it("puts a hidden block and the inline anchors after it back in order when one range removes them all", () => {
    const editor = createEditor(
      storyDocument(
        hiddenBlock(),
        paragraph(
          textNode("x1"),
          hiddenInline(OTHER_ANCHOR_ID),
          textNode("x2"),
          hiddenInline(THIRD_ANCHOR_ID),
          textNode("x3"),
        ),
        paragraph(textNode("keep")),
      ),
    );
    const last = anchorsIn(editor.state.doc)[2].pos;

    editor.commands.setTextSelection({ from: 1, to: last + 2 });
    editor.commands.deleteSelection();

    expect(editor.state.doc.child(1).type.name).toBe(STORY_NODE.hiddenBlock);
    expect(editor.state.doc.lastChild?.textContent).toBe("keep");
    expect(anchorsIn(editor.state.doc).map(({ id }) => id)).toEqual([
      ANCHOR_ID,
      OTHER_ANCHOR_ID,
      THIRD_ANCHOR_ID,
    ]);
  });

  it("deletes the visible character before an inline anchor on Backspace", () => {
    const editor = createEditor(inlineDocument());
    const anchor = firstAnchorPos(editor);

    editor.commands.setTextSelection(anchor + 1);
    const event = pressKey(editor, "Backspace");

    expect(event.defaultPrevented).toBe(true);
    expect(editor.state.doc.child(1).textContent).toBe("acd");
    expect(anchorsIn(editor.state.doc)).toEqual([
      { id: ANCHOR_ID, type: STORY_NODE.hiddenInline, pos: anchor - 1 },
    ]);
    expect(editor.state.selection.head).toBe(anchor);
  });

  it("deletes the visible character after an inline anchor on Delete", () => {
    const editor = createEditor(inlineDocument());
    const anchor = firstAnchorPos(editor);

    editor.commands.setTextSelection(anchor);
    pressKey(editor, "Delete");

    expect(editor.state.doc.child(1).textContent).toBe("abd");
    expect(firstAnchorPos(editor)).toBe(anchor);
    expect(editor.state.selection.head).toBe(anchor);
  });

  it.each([
    ["Backspace at the start of the next paragraph", "Backspace", 2],
    ["Delete at the end of the previous paragraph", "Delete", -1],
  ])("joins paragraphs across a hidden block with %s", (_label, key, offset) => {
    const editor = createEditor(blockDocument());
    const block = firstAnchorPos(editor);

    editor.commands.setTextSelection(block + offset);
    pressKey(editor, key);

    expect(editor.state.doc.child(1).textContent).toBe("abcdef");
    expect(editor.state.doc.child(2).type.name).toBe(STORY_NODE.hiddenBlock);
    expect(editor.state.selection.head).toBe(block - 1);
  });
});

describe("HiddenAnchors collaboration", () => {
  it("restores an anchor a local transaction removes", () => {
    const editor = createEditor(inlineDocument());
    const anchor = firstAnchorPos(editor);

    editor.view.dispatch(editor.state.tr.delete(anchor, anchor + 1));

    expect(anchorsIn(editor.state.doc).map(({ id }) => id)).toEqual([ANCHOR_ID]);
  });

  it("leaves a y-sync transaction that removes an anchor untouched", () => {
    const editor = createEditor(inlineDocument());
    const anchor = firstAnchorPos(editor);

    editor.view.dispatch(
      editor.state.tr.delete(anchor, anchor + 1).setMeta(Y_SYNC_META, { isChangeOrigin: true }),
    );

    expect(anchorsIn(editor.state.doc)).toEqual([]);
    expect(editor.state.doc.child(1).textContent).toBe("abcd");
  });
});
