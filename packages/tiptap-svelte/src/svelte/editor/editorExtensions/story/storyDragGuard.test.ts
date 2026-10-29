// @vitest-environment jsdom

import type { Editor, JSONContent } from "@tiptap/core";
import { textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { afterEach, describe, expect, it } from "vitest";
import { STORY_NOT_DRAGGABLE_CLASS, StoryDragGuard } from "./storyDragGuard";
import {
  CIRCLE_GATE,
  createStoryEditor,
  hiddenBlock,
  hiddenInline,
  paragraph,
  privateSection,
  storyDocument,
} from "./storyEditorFixtures";

const editors: Editor[] = [];

const createEditor = (content: JSONContent) => {
  const editor = createStoryEditor({ content, extensions: [StoryDragGuard] });

  editors.push(editor);

  return editor;
};

const pinnedBlocks = (editor: Editor) =>
  Array.from(editor.view.dom.children).map((element) =>
    element.classList.contains(STORY_NOT_DRAGGABLE_CLASS),
  );

afterEach(() => {
  for (const editor of editors.splice(0)) {
    editor.destroy();
  }
});

describe("StoryDragGuard", () => {
  it("pins the title, region markers, block anchors and blocks holding an inline anchor", () => {
    const editor = createEditor(
      storyDocument(
        { type: STORY_NODE.region, attrs: { kind: "now" } },
        paragraph(textNode("Free to move")),
        hiddenBlock(),
        paragraph(textNode("ab"), hiddenInline(), textNode("cd")),
        privateSection(
          CIRCLE_GATE,
          paragraph(textNode("x"), hiddenInline("ABCDEFGHIJKLMNOPQRSTUV")),
        ),
        privateSection(CIRCLE_GATE, paragraph(textNode("Also free"))),
      ),
    );

    expect(pinnedBlocks(editor)).toEqual([true, true, false, true, true, true, false]);
  });

  it("follows an edit that adds an inline anchor", () => {
    const editor = createEditor(storyDocument(paragraph(textNode("abc"))));

    expect(pinnedBlocks(editor)).toEqual([true, false]);

    editor.commands.insertContentAt(editor.state.doc.child(0).nodeSize + 2, hiddenInline());

    expect(pinnedBlocks(editor)).toEqual([true, true]);
  });
});
