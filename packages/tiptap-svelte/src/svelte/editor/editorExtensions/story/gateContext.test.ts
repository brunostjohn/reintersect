// @vitest-environment jsdom

import type { Editor, JSONContent } from "@tiptap/core";
import { textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { STORY_GATE_MARK } from "@reintersect/tiptap/isomorphic/story/attrs";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import Harness from "./GateContextHarness.test.svelte";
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
const mounted: Array<ReturnType<typeof mount>> = [];

const SECRET = "secret";

const createEditor = (...content: ReadonlyArray<JSONContent>) => {
  const editor = createStoryEditor({ content: storyDocument(...content), extensions: [] });

  editors.push(editor);

  return editor;
};

const gateAt = (editor: Editor, pos: number) => {
  editor.commands.setTextSelection(pos);
  const component = mount(Harness, { target: document.body });

  mounted.push(component);
  component.setEditor(editor);
  flushSync();

  return component;
};

const bodyStart = (editor: Editor) => editor.state.doc.child(0).nodeSize;

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));

  for (const editor of editors.splice(0)) {
    editor.destroy();
  }

  document.body.replaceChildren();
});

describe("useGateContext", () => {
  it("reports the gate of the private section around the caret", () => {
    const editor = createEditor(privateSection(CIRCLE_GATE, paragraph(textNode(SECRET))));

    expect(gateAt(editor, bodyStart(editor) + 3).gate()).toBe(CIRCLE_GATE);
  });

  it("reports the gate mark of the run the caret sits in", () => {
    const editor = createEditor(
      paragraph(textNode("Open "), textNode(SECRET, [gateMark(PAIR_GATE)]), textNode(" again")),
    );

    expect(gateAt(editor, bodyStart(editor) + 1 + "Open s".length).gate()).toBe(PAIR_GATE);
  });

  it("reports the story audience in plain text", () => {
    const editor = createEditor(paragraph(textNode("Open text")));

    expect(gateAt(editor, bodyStart(editor) + 2).gate()).toBeNull();
  });

  it("follows the caret and stored marks", async () => {
    const editor = createEditor(
      paragraph(textNode("Open text")),
      privateSection(CIRCLE_GATE, paragraph(textNode(SECRET))),
    );
    const component = gateAt(editor, bodyStart(editor) + 2);

    editor.commands.setTextSelection(bodyStart(editor) + "Open text".length + 5);
    await Promise.resolve();

    expect(component.gate()).toBe(CIRCLE_GATE);

    editor.commands.setTextSelection(bodyStart(editor) + 2);
    editor.view.dispatch(
      editor.state.tr.addStoredMark(
        editor.schema.marks[STORY_GATE_MARK].create({ gate: PAIR_GATE }),
      ),
    );
    await Promise.resolve();

    expect(component.gate()).toBe(PAIR_GATE);
  });
});
