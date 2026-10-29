// @vitest-environment jsdom

import type { Editor, JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it } from "vitest";
import {
  createStoryEditor,
  hiddenBlock,
  paragraph,
  storyDocument,
  Y_SYNC_META,
} from "./storyEditorFixtures";
import { leaveStageDown, openStageEnd, StoryOffstage, storyEndOf } from "./storyOffstage";

const text = (value: string): JSONContent => ({ type: "text", text: value });

const region = (kind: "now" | "history"): JSONContent => ({
  type: STORY_NODE.region,
  attrs: { kind },
});

const live = (kind = "conversations"): JSONContent => ({ type: STORY_NODE.live, attrs: { kind } });

const WRITTEN = storyDocument(
  paragraph(text("Body")),
  region("now"),
  paragraph(text("Where it stands")),
  live("conversations"),
  live("decisions"),
  region("history"),
  paragraph(text("Monday")),
);

const SEEDED = storyDocument(region("now"), live(), region("history"));

const STAGE_END = 31;

const TRAILING_EMPTY = storyDocument(paragraph(text("Body")), paragraph(), region("history"));

const TRAILING_EMPTY_CARET = 14;

const ANCHOR_END = storyDocument(paragraph(text("Body")), hiddenBlock(), region("history"));

const editors: Editor[] = [];

const editorWith = (content: JSONContent, editable = true) => {
  const editor = createStoryEditor({ content, extensions: [StoryOffstage] });

  editor.setEditable(editable);
  editors.push(editor);

  return editor;
};

const select = (editor: Editor, from: number, to = from) => {
  editor.view.dispatch(
    editor.state.tr.setSelection(TextSelection.create(editor.state.doc, from, to)),
  );
};

const typeNames = (editor: Editor) => editor.state.doc.children.map((node) => node.type.name);

const pressDown = (editor: Editor, atEdge = true) =>
  leaveStageDown({
    state: editor.state,
    dispatch: (tr) => editor.view.dispatch(tr),
    focus: () => undefined,
    editable: editor.isEditable,
    endOfTextblock: () => atEdge,
  });

const clickEnd = (editor: Editor) =>
  openStageEnd({
    state: editor.state,
    dispatch: (tr) => editor.view.dispatch(tr),
    focus: () => undefined,
    editable: editor.isEditable,
  });

const placeholders = (editor: Editor) =>
  editor.view.dom.querySelectorAll(`[data-placeholder="${m.editor_stories_body_placeholder()}"]`);

afterEach(() => {
  for (const editor of editors.splice(0)) {
    editor.destroy();
  }
});

describe("offstage blocks", () => {
  it("hides live blocks and History from the editor", () => {
    const editor = editorWith(WRITTEN);
    const hidden = editor.view.dom.querySelectorAll("[data-story-offstage]");

    expect(hidden).toHaveLength(4);
    expect(
      editor.view.dom.querySelector('[data-type="storyLive"]:not([data-story-offstage])'),
    ).toBeNull();
    expect(editor.view.dom.textContent).toContain("Where it stands");
  });

  it("refuses a local edit that removes a hidden block", () => {
    const editor = editorWith(WRITTEN);
    const before = typeNames(editor);

    editor.view.dispatch(editor.state.tr.delete(STAGE_END, STAGE_END + 1));

    expect(typeNames(editor)).toEqual(before);
  });

  it("refuses a local edit that writes into History", () => {
    const editor = editorWith(WRITTEN);
    const before = typeNames(editor);

    editor.view.dispatch(
      editor.state.tr.insert(
        editor.state.doc.content.size,
        editor.schema.nodes.paragraph.create(null, editor.schema.text("Sneaky")),
      ),
    );

    expect(typeNames(editor)).toEqual(before);
  });

  it("lets the writer change hidden blocks", () => {
    const editor = editorWith(WRITTEN);

    editor.view.dispatch(
      editor.state.tr
        .delete(STAGE_END, STAGE_END + 1)
        .setMeta(Y_SYNC_META, { isChangeOrigin: true }),
    );

    expect(typeNames(editor).filter((name) => name === STORY_NODE.live)).toHaveLength(1);
  });
});

describe("the caret stays on stage", () => {
  it("pulls a caret placed in History back to the end of the body", () => {
    const editor = editorWith(WRITTEN);

    select(editor, editor.state.doc.content.size - 2);

    expect(editor.state.selection.from).toBe(STAGE_END - 1);
  });

  it("never selects a hidden block", () => {
    const editor = editorWith(WRITTEN);

    editor.view.dispatch(
      editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, STAGE_END)),
    );

    expect(editor.state.selection).toBeInstanceOf(TextSelection);
    expect(editor.state.selection.from).toBe(STAGE_END - 1);
  });

  it("stops a range at the end of the body", () => {
    const editor = editorWith(WRITTEN);

    select(editor, 10, editor.state.doc.content.size - 2);

    expect([editor.state.selection.anchor, editor.state.selection.head]).toEqual([
      10,
      STAGE_END - 1,
    ]);
  });
});

describe("the end of the body", () => {
  it("adds nothing after a body that ends in text", () => {
    const editor = editorWith(WRITTEN);

    expect(placeholders(editor)).toHaveLength(0);
    expect(editor.view.dom.childElementCount).toBe(editor.state.doc.childCount);
  });

  it("adds nothing under the title of an empty story", () => {
    const editor = editorWith(SEEDED);

    expect(placeholders(editor)).toHaveLength(0);
    expect(editor.view.dom.childElementCount).toBe(editor.state.doc.childCount);
  });

  it("hints on a trailing empty paragraph", () => {
    const editor = editorWith(TRAILING_EMPTY);
    const empty = placeholders(editor).item(0);

    expect(placeholders(editor)).toHaveLength(1);
    expect(empty?.matches("p.is-empty")).toBe(true);
    expect(empty).toBe(editor.view.nodeDOM(TRAILING_EMPTY_CARET - 1));
  });

  it("drops the hint for readers who can't edit", () => {
    const editor = editorWith(TRAILING_EMPTY, false);

    expect(placeholders(editor)).toHaveLength(0);
  });

  it("reports whether anything is written and whether the body ends on an empty line", () => {
    expect(storyEndOf(editorWith(SEEDED).state)).toEqual({ written: false, trailingEmpty: false });
    expect(storyEndOf(editorWith(WRITTEN).state)).toEqual({ written: true, trailingEmpty: false });
    expect(storyEndOf(editorWith(TRAILING_EMPTY).state)).toEqual({
      written: true,
      trailingEmpty: true,
    });
  });

  it("opens a line under the title of an empty story", () => {
    const editor = editorWith(SEEDED);

    expect(clickEnd(editor)).toBe(true);
    expect(typeNames(editor).slice(0, 3)).toEqual([
      STORY_NODE.title,
      "paragraph",
      STORY_NODE.region,
    ]);
    expect(editor.state.selection.$from.parent).toBe(editor.state.doc.child(1));
    expect(storyEndOf(editor.state)).toEqual({ written: false, trailingEmpty: true });
  });

  it("opens a line below a last block without text", () => {
    const editor = editorWith(ANCHOR_END);

    expect(clickEnd(editor)).toBe(true);
    expect(typeNames(editor)).toEqual([
      STORY_NODE.title,
      "paragraph",
      STORY_NODE.hiddenBlock,
      "paragraph",
      STORY_NODE.region,
    ]);
    expect(editor.state.selection.$from.parent).toBe(editor.state.doc.child(3));
  });

  it("puts the caret at the end of a last block with text instead of forcing a line", () => {
    const editor = editorWith(WRITTEN);
    const before = typeNames(editor);

    expect(clickEnd(editor)).toBe(true);
    expect(typeNames(editor)).toEqual(before);
    expect(editor.state.selection.from).toBe(STAGE_END - 1);
  });

  it("reuses a trailing empty paragraph", () => {
    const editor = editorWith(TRAILING_EMPTY);
    const before = typeNames(editor);

    expect(clickEnd(editor)).toBe(true);
    expect(typeNames(editor)).toEqual(before);
    expect(editor.state.selection.from).toBe(TRAILING_EMPTY_CARET);
  });

  it("leaves the story alone for readers who can't edit", () => {
    const editor = editorWith(SEEDED, false);
    const before = typeNames(editor);

    expect(clickEnd(editor)).toBe(false);
    expect(typeNames(editor)).toEqual(before);
  });

  it("opens a line with ArrowDown from the last line of the body", () => {
    const editor = editorWith(WRITTEN);

    select(editor, STAGE_END - 1);

    expect(pressDown(editor)).toBe(true);
    expect(editor.state.doc.child(4).type.name).toBe("paragraph");
    expect(editor.state.selection.$from.parent).toBe(editor.state.doc.child(4));
  });

  it("holds ArrowDown in a trailing empty paragraph", () => {
    const editor = editorWith(TRAILING_EMPTY);
    const before = typeNames(editor);

    select(editor, TRAILING_EMPTY_CARET);

    expect(pressDown(editor)).toBe(true);
    expect(typeNames(editor)).toEqual(before);
  });

  it("leaves ArrowDown to the browser above the last block", () => {
    const editor = editorWith(WRITTEN);

    select(editor, 10);

    expect(pressDown(editor)).toBe(false);
  });
});
