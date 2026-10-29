import type { Editor, JSONContent } from "@tiptap/core";
import { textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { STORY_GATE_MARK } from "@reintersect/tiptap/isomorphic/story/attrs";
import { StoryGateBoundaryGuard } from "./gateBoundaryGuard";
import {
  CIRCLE_GATE,
  createStoryEditor,
  gateMark,
  PAIR_GATE,
  paragraph,
  privateSection,
  storyDocument,
} from "./storyEditorFixtures";

const editors: Editor[] = [];

export const createGuardedEditor = (
  content: JSONContent,
  extensions = [StoryGateBoundaryGuard],
) => {
  const editor = createStoryEditor({ content, extensions });

  editors.push(editor);

  return editor;
};

export const destroyGuardedEditors = () => {
  for (const editor of editors.splice(0)) {
    editor.destroy();
  }
};

export const sectionBelow = () =>
  storyDocument(paragraph(textNode("ab")), privateSection(CIRCLE_GATE, paragraph(textNode("XX"))));

export const sectionAbove = () =>
  storyDocument(privateSection(CIRCLE_GATE, paragraph(textNode("XX"))), paragraph(textNode("ab")));

export const twoLineSection = () =>
  storyDocument(
    paragraph(textNode("ab")),
    privateSection(CIRCLE_GATE, paragraph(textNode("XX")), paragraph(textNode("YY"))),
  );

export const gatedText = () =>
  storyDocument(
    paragraph(textNode("We "), textNode("ship Friday", [gateMark(PAIR_GATE), { type: "bold" }])),
  );

export const childStart = (editor: Editor, index: number) =>
  editor.state.doc.children.slice(0, index).reduce((pos, child) => pos + child.nodeSize, 0);

export const docJson = (editor: Editor) => editor.state.doc.toJSON();

export const marksOn = (editor: Editor, index: number) =>
  editor.state.doc
    .child(1)
    .child(index)
    .marks.map((mark) => mark.type.name);

export const gatesOn = (editor: Editor, index: number) =>
  editor.state.doc
    .child(1)
    .child(index)
    .marks.filter((mark) => mark.type.name === STORY_GATE_MARK)
    .map((mark) => mark.attrs.gate);
