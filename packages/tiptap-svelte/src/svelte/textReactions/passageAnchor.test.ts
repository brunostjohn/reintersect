// @vitest-environment jsdom

import type { Editor, JSONContent } from "@tiptap/core";
import { textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { AllSelection, TextSelection } from "@tiptap/pm/state";
import { Option } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import {
  CIRCLE_GATE,
  createStoryEditor,
  gateMark,
  hiddenInline,
  PAIR_GATE,
  storyDocument,
} from "#svelte/editor/editorExtensions/story/storyEditorFixtures.ts";
import { storyPassageAnchorFromSelection } from "./passageAnchor.ts";
import { passageBlock } from "./passageReactionsFixtures.ts";

const editors: Editor[] = [];

const createEditor = (...blocks: ReadonlyArray<JSONContent>) => {
  const editor = createStoryEditor({ content: storyDocument(...blocks), extensions: [] });

  editors.push(editor);

  return editor;
};

const textPosition = (editor: Editor, needle: string) => {
  const positions: number[] = [];

  editor.state.doc.descendants((node, pos) => {
    const text = node.text ?? "";
    if (node.isText && text.includes(needle)) positions.push(pos + text.indexOf(needle));
  });

  return positions[0] ?? -1;
};

const anchorOf = (editor: Editor, needle: string) => {
  const start = textPosition(editor, needle);

  return storyPassageAnchorFromSelection({
    state: editor.state,
    selection: TextSelection.create(editor.state.doc, start, start + needle.length),
  });
};

const anchorAcross = (editor: Editor, from: string, to: string) =>
  storyPassageAnchorFromSelection({
    state: editor.state,
    selection: TextSelection.create(
      editor.state.doc,
      textPosition(editor, from),
      textPosition(editor, to) + to.length,
    ),
  });

const gatedBudgetBlock = () =>
  passageBlock(
    "block-budget",
    textNode("Board approved the "),
    textNode("budget for Q3", [gateMark(CIRCLE_GATE)]),
    textNode(" yesterday"),
  );

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

describe("storyPassageAnchorFromSelection", () => {
  it("anchors a selection inside one block by block id and its offset in the gate run", () => {
    const editor = createEditor(
      passageBlock("block-launch", textNode("The mobile launch ships Friday once QA signs off.")),
    );

    expect(anchorOf(editor, "ships Friday")).toEqual(
      Option.some({
        blockId: "block-launch",
        exact: "ships Friday",
        prefix: "The mobile launch ",
        suffix: " once QA signs off.",
        start: 18,
      }),
    );
  });

  it("counts offsets in the projected text, where a hard break is a newline", () => {
    const editor = createEditor(
      passageBlock(
        "block-lines",
        textNode("Line one"),
        { type: "hardBreak" },
        textNode("Line two"),
      ),
    );

    expect(Option.map(anchorOf(editor, "two"), ({ start, prefix }) => ({ start, prefix }))).toEqual(
      Option.some({ start: 14, prefix: "Line one\nLine " }),
    );
  });

  it("clips the prefix and suffix to the gate run of the selection", () => {
    const editor = createEditor(gatedBudgetBlock());

    expect(
      Option.map(anchorOf(editor, "budget"), ({ prefix, suffix }) => ({ prefix, suffix })),
    ).toEqual(Option.some({ prefix: "", suffix: " for Q3" }));
    expect(
      Option.map(anchorOf(editor, "approved"), ({ prefix, suffix }) => ({ prefix, suffix })),
    ).toEqual(Option.some({ prefix: "Board ", suffix: " the " }));
  });

  it("returns None for a selection that spans two gate runs", () => {
    const editor = createEditor(
      gatedBudgetBlock(),
      passageBlock(
        "block-pair",
        textNode("Ada said ", [gateMark(CIRCLE_GATE)]),
        textNode("ship it", [gateMark(PAIR_GATE)]),
      ),
    );

    expect(anchorAcross(editor, "the ", "budget")).toEqual(Option.none());
    expect(anchorAcross(editor, "said", "ship")).toEqual(Option.none());
  });

  it("returns None for a selection that spans blocks", () => {
    const editor = createEditor(
      passageBlock("block-a", textNode("First block")),
      passageBlock("block-b", textNode("Second block")),
    );

    expect(anchorAcross(editor, "block", "Second")).toEqual(Option.none());
    expect(
      storyPassageAnchorFromSelection({
        state: editor.state,
        selection: new AllSelection(editor.state.doc),
      }),
    ).toEqual(Option.none());
  });

  it("returns None only for a hidden anchor strictly inside the selection", () => {
    const editor = createEditor(
      passageBlock("block-hidden", textNode("It ships "), hiddenInline(), textNode("Friday now.")),
    );

    expect(anchorAcross(editor, "ships", "Friday")).toEqual(Option.none());
    expect(Option.map(anchorOf(editor, "It"), ({ exact, suffix }) => ({ exact, suffix }))).toEqual(
      Option.some({ exact: "It", suffix: " ships " }),
    );
  });

  it("allows a selection that ends against a hidden anchor and counts from the run there", () => {
    const editor = createEditor(
      passageBlock("block-hidden", textNode("It ships "), hiddenInline(), textNode("Friday now.")),
    );

    expect(anchorOf(editor, "Friday")).toEqual(
      Option.some({
        blockId: "block-hidden",
        exact: "Friday",
        prefix: "",
        suffix: " now.",
        start: 0,
      }),
    );
    expect(anchorOf(editor, "It ships ")).toEqual(
      Option.some({
        blockId: "block-hidden",
        exact: "It ships ",
        prefix: "",
        suffix: "",
        start: 0,
      }),
    );
  });

  it("returns None for the title, which has no block id, and for an empty selection", () => {
    const editor = createEditor(passageBlock("block-launch", textNode("Ships Friday")));

    expect(anchorOf(editor, "Story")).toEqual(Option.none());
    expect(
      storyPassageAnchorFromSelection({
        state: editor.state,
        selection: TextSelection.create(editor.state.doc, textPosition(editor, "Friday")),
      }),
    ).toEqual(Option.none());
  });
});
