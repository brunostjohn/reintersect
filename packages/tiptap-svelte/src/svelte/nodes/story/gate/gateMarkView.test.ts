// @vitest-environment jsdom

import { m } from "@reintersect/copy/messages";
import { getBaseExtensions, STORY_GATE_MARK } from "@reintersect/tiptap/isomorphic";
import { textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { Editor, type JSONContent } from "@tiptap/core";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import {
  CIRCLE_GATE,
  gateMark,
  PAIR_GATE,
  paragraph,
  provenanceMark,
  storyDocument,
} from "#svelte/editor/editorExtensions/story/storyEditorFixtures.ts";
import { STORY_GATE_MARK_CLASS } from "#svelte/nodes/story/visual.ts";
import { GateMark } from "./extension";
import { STORY_GATE_LEAD_ATTRIBUTE } from "./leadingSpace.ts";

const RICH_CONTENT_INTERACTIVE_KEY = Symbol.for("@reintersect/tiptap/rich-content-interactive");

const editors: Editor[] = [];

const gated = (text: string, gate: string, ...marks: NonNullable<JSONContent["marks"]>) =>
  textNode(text, [gateMark(gate), ...marks]);

const PRICING = storyDocument(paragraph(textNode("Pricing "), gated("stays private", CIRCLE_GATE)));

const CITED = storyDocument(
  paragraph(
    textNode("We shipped."),
    gated(" ", CIRCLE_GATE),
    gated("The founder rate holds.", CIRCLE_GATE, provenanceMark()),
  ),
);

const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

const createEditor = (content: JSONContent = PRICING) => {
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [
      ...getBaseExtensions({ type: "story" }).filter(({ name }) => name !== STORY_GATE_MARK),
      GateMark.configure({
        contexts: new Map([[RICH_CONTENT_INTERACTIVE_KEY, { current: false }]]),
      }),
    ],
    content,
  });

  editors.push(editor);

  return editor;
};

afterEach(() => {
  for (const editor of editors.splice(0)) {
    editor.destroy();
  }
});

describe("live gate mark", () => {
  it("renders through the shared gate component with the text inside its tint", () => {
    const editor = createEditor();
    const view = editor.view.dom.querySelector<HTMLElement>(`.mark-${STORY_GATE_MARK}`);
    const tint = view?.querySelector<HTMLElement>(`[data-story-gate="${CIRCLE_GATE}"]`);

    expect(view?.tagName).toBe("SPAN");
    expect(tint?.className).toBe(STORY_GATE_MARK_CLASS);
    expect(tint?.textContent).toBe("stays private");
    expect(editor.view.dom.querySelector("p div")).toBeNull();
  });

  it("puts a quiet lock before the private text without adding it to the story", () => {
    const editor = createEditor();
    const tint = editor.view.dom.querySelector<HTMLElement>(`[data-story-gate="${CIRCLE_GATE}"]`);
    const lock = tint?.querySelector<HTMLElement>("[data-story-gate-lock]");

    expect(tint?.firstElementChild).toBe(lock);
    expect(lock?.getAttribute("contenteditable")).toBe("false");
    expect(lock?.getAttribute("aria-label")).toBe(m.editor_stories_gate_tooltip_private());
    expect(editor.state.doc.textContent).toBe("StoryPricing stays private");
  });

  it("draws one tint and one lock over a space and a cited sentence under the same gate", () => {
    const editor = createEditor(CITED);
    const tints = editor.view.dom.querySelectorAll<HTMLElement>(
      `[data-story-gate="${CIRCLE_GATE}"]`,
    );

    expect(editor.view.dom.querySelectorAll(`.mark-${STORY_GATE_MARK}`)).toHaveLength(1);
    expect(tints).toHaveLength(1);
    expect(tints[0]?.querySelectorAll("[data-story-gate-lock]")).toHaveLength(1);
    expect(tints[0]?.textContent).toBe(" The founder rate holds.");
    expect(tints[0]?.querySelector("[data-provenance]")?.textContent).toBe(
      "The founder rate holds.",
    );
  });

  it("keeps one lock per audience when two gated runs touch", () => {
    const editor = createEditor(
      storyDocument(
        paragraph(gated("Ada's offer", PAIR_GATE), gated(" and the budget", CIRCLE_GATE)),
      ),
    );
    const tints = editor.view.dom.querySelectorAll<HTMLElement>("[data-story-gate]");

    expect(Array.from(tints, (tint) => tint.dataset.storyGate)).toEqual([PAIR_GATE, CIRCLE_GATE]);
    expect(editor.view.dom.querySelectorAll("[data-story-gate-lock]")).toHaveLength(2);
  });

  it("flags a run that opens with its separator space so the lock reads after the space", async () => {
    const editor = createEditor(CITED);
    const tint = () => editor.view.dom.querySelector<HTMLElement>("[data-story-gate]");

    flushSync();

    expect(tint()?.hasAttribute(STORY_GATE_LEAD_ATTRIBUTE)).toBe(true);

    const space = editor.state.doc.child(0).nodeSize + 1 + "We shipped.".length;

    editor.view.dispatch(editor.state.tr.delete(space, space + 1));
    await nextTask();

    expect(tint()?.textContent).toBe("The founder rate holds.");
    expect(tint()?.hasAttribute(STORY_GATE_LEAD_ATTRIBUTE)).toBe(false);
  });

  it("leaves a run that opens with a word unflagged", () => {
    const editor = createEditor();

    flushSync();

    expect(
      editor.view.dom.querySelector("[data-story-gate]")?.hasAttribute(STORY_GATE_LEAD_ATTRIBUTE),
    ).toBe(false);
  });

  it("keeps typing at the end of private text private", () => {
    const editor = createEditor();

    editor.view.dispatch(editor.state.tr.insertText("!", editor.state.doc.content.size - 1));

    expect(editor.getJSON().content?.[1]?.content?.[1]).toMatchObject({
      text: "stays private!",
      marks: [{ type: STORY_GATE_MARK, attrs: { gate: CIRCLE_GATE } }],
    });
  });
});
