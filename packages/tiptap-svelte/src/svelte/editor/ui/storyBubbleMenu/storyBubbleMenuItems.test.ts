// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import type { EditorState } from "@tiptap/pm/state";
import type { StoryEditorAdapter } from "#svelte/nodes/story/types.ts";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic";
import { textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  CIRCLE_GATE,
  gateMark,
  PAIR_GATE,
  privateSection,
} from "#svelte/editor/editorExtensions/story/storyEditorFixtures.ts";
import {
  BUBBLE_ADAPTER,
  block,
  GATED_BLOCK,
  PUBLIC_BLOCK,
  selecting,
} from "./storyBubbleMenuFixtures.ts";
import {
  passageTarget,
  storyBubbleMenuItems,
  storyBubbleMenuShows,
} from "./storyBubbleMenuItems.ts";

interface BubbleHost {
  readonly adapter?: StoryEditorAdapter | undefined;
  readonly mutationsEnabled?: boolean;
}

const gateOf = (state: EditorState) =>
  Option.getOrUndefined(Option.map(passageTarget(state), ({ gate }) => gate));

const itemsFor = (state: EditorState, host: BubbleHost = {}) =>
  storyBubbleMenuItems({ state, adapter: BUBBLE_ADAPTER, mutationsEnabled: true, ...host });

describe("storyBubbleMenuShows", () => {
  it("shows over body text", () => {
    expect(storyBubbleMenuShows(selecting({ content: [GATED_BLOCK], from: "ship" }))).toBe(true);
  });

  it("stays hidden over the title and inside an agent prompt", () => {
    const prompt: JSONContent = {
      type: STORY_NODE.agentPrompt,
      attrs: { blockId: "prompt-1", state: "draft" },
      content: [textNode("Draft the plan")],
    };

    expect(storyBubbleMenuShows(selecting({ content: [GATED_BLOCK], from: "Story" }))).toBe(false);
    expect(storyBubbleMenuShows(selecting({ content: [prompt], from: "Draft" }))).toBe(false);
  });
});

describe("storyBubbleMenuItems", () => {
  it("offers React, Steer and Make private for public text", () => {
    expect(itemsFor(selecting({ content: [PUBLIC_BLOCK], from: "forty teams" }))).toEqual({
      react: true,
      steer: true,
      makePrivate: true,
    });
  });

  it("hides each story item the host doesn't support", () => {
    const state = selecting({ content: [PUBLIC_BLOCK], from: "forty teams" });

    expect(itemsFor(state, { adapter: undefined })).toEqual({
      react: false,
      steer: false,
      makePrivate: false,
    });
    expect(itemsFor(state, { adapter: { ...BUBBLE_ADAPTER, react: undefined } }).react).toBe(false);
    expect(itemsFor(state, { adapter: { ...BUBBLE_ADAPTER, steer: undefined } }).steer).toBe(false);
    expect(
      itemsFor(state, { adapter: { ...BUBBLE_ADAPTER, narrowGate: undefined } }).makePrivate,
    ).toBe(false);
    expect(
      itemsFor(state, { adapter: { ...BUBBLE_ADAPTER, useGateChoices: undefined } }).makePrivate,
    ).toBe(false);
    expect(itemsFor(state, { mutationsEnabled: false }).makePrivate).toBe(false);
  });

  it("steers and reacts inside a private section with its gate but never narrows it again", () => {
    const state = selecting({
      content: [privateSection(CIRCLE_GATE, block("para-private", textNode("Only design")))],
      from: "design",
    });

    expect(gateOf(state)).toBe(CIRCLE_GATE);
    expect(itemsFor(state)).toEqual({ react: true, steer: true, makePrivate: false });
  });

  it("hides React and Steer for text whose gate mark differs from its section's gate", () => {
    const state = selecting({
      content: [
        privateSection(
          CIRCLE_GATE,
          block("para-pair", textNode("Only the pair", [gateMark(PAIR_GATE)])),
        ),
      ],
      from: "pair",
    });

    expect(Option.isNone(passageTarget(state))).toBe(true);
    expect(itemsFor(state)).toEqual({ react: false, steer: false, makePrivate: false });
  });

  it("carries the gate when a gate mark repeats its section's gate", () => {
    const state = selecting({
      content: [
        privateSection(CIRCLE_GATE, block("para-same", textNode("Same", [gateMark(CIRCLE_GATE)]))),
      ],
      from: "Same",
    });

    expect(gateOf(state)).toBe(CIRCLE_GATE);
  });

  it("hides React and Steer when the selection spans section text and a nested gate mark", () => {
    const state = selecting({
      content: [
        privateSection(
          CIRCLE_GATE,
          block("para-mixed", textNode("Design "), textNode("pair", [gateMark(PAIR_GATE)])),
        ),
      ],
      from: "Design",
      to: "pair",
    });

    expect(Option.isNone(passageTarget(state))).toBe(true);
  });

  it("carries the gate mark's gate for gated text and never narrows it again", () => {
    const state = selecting({ content: [GATED_BLOCK], from: "founder rate" });

    expect(gateOf(state)).toBe(CIRCLE_GATE);
    expect(itemsFor(state).makePrivate).toBe(false);
  });

  it("narrows a public sentence beside gated text in the same block", () => {
    const state = selecting({ content: [GATED_BLOCK], from: "ship on" });

    expect(gateOf(state)).toBeNull();
    expect(itemsFor(state)).toEqual({ react: true, steer: true, makePrivate: true });
  });

  it("clips the passage to its gate run so neighbouring text never leaks", () => {
    const publicPassage = passageTarget(selecting({ content: [GATED_BLOCK], from: "Friday." }));
    const gatedPassage = passageTarget(selecting({ content: [GATED_BLOCK], from: "stays" }));

    expect(Option.getOrThrow(publicPassage).anchor.exact).toBe("Friday.");
    expect(Option.getOrThrow(publicPassage).anchor.suffix).not.toContain("Pricing");
    expect(Option.getOrThrow(gatedPassage).anchor.prefix).not.toContain("Friday");
    expect(Option.getOrThrow(gatedPassage).anchor.suffix).not.toContain("March");
    expect(Option.getOrThrow(gatedPassage).anchor.blockId).toBe("para-gated");
  });

  it("offers nothing for a selection that crosses a gate boundary", () => {
    const state = selecting({ content: [GATED_BLOCK], from: "Friday.", to: "Pricing" });

    expect(Option.isNone(passageTarget(state))).toBe(true);
    expect(itemsFor(state)).toEqual({ react: false, steer: false, makePrivate: false });
  });

  it("offers only Make private for a selection across blocks", () => {
    const state = selecting({
      content: [block("para-1", textNode("First thought")), block("para-2", textNode("Second"))],
      from: "thought",
      to: "Second",
    });

    expect(itemsFor(state)).toEqual({ react: false, steer: false, makePrivate: true });
  });
});
