// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { getBaseExtensions, STORY_NODE } from "@reintersect/tiptap/isomorphic";
import { textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { getSchema } from "@tiptap/core";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { describe, expect, it, vi } from "vitest";
import {
  storyDocument,
  Y_SYNC_META,
} from "#svelte/editor/editorExtensions/story/storyEditorFixtures.ts";
import { STORY_INSTRUCTION_MAX_LENGTH } from "#svelte/nodes/story/limits.ts";
import { submitAgentPrompt } from "./agentPromptKeymap.ts";
import { keepsAgentPromptsWithinLimit } from "./agentPromptLimit.ts";

const schema = getSchema(getBaseExtensions({ type: "story" }));

const TITLE_SIZE = "Story".length + 2;

const prompt = (length: number): JSONContent => ({
  type: STORY_NODE.agentPrompt,
  attrs: { blockId: "prompt-1", state: "draft" },
  content: [textNode("a".repeat(length))],
});

const stateWithPrompt = (length: number) => {
  const doc = schema.nodeFromJSON(storyDocument(prompt(length)));

  return EditorState.create({
    schema,
    doc,
    selection: TextSelection.create(doc, TITLE_SIZE + 1 + length),
  });
};

describe("keepsAgentPromptsWithinLimit", () => {
  it("lets a prompt grow up to the instruction limit", () => {
    const state = stateWithPrompt(STORY_INSTRUCTION_MAX_LENGTH - 1);

    expect(keepsAgentPromptsWithinLimit(state.tr.insertText("b"))).toBe(true);
  });

  it("refuses typing past the limit", () => {
    const state = stateWithPrompt(STORY_INSTRUCTION_MAX_LENGTH);

    expect(keepsAgentPromptsWithinLimit(state.tr.insertText("b"))).toBe(false);
  });

  it("lets an over-long prompt shrink", () => {
    const state = stateWithPrompt(STORY_INSTRUCTION_MAX_LENGTH + 5);
    const end = state.selection.from;

    expect(keepsAgentPromptsWithinLimit(state.tr.delete(end - 3, end))).toBe(true);
  });

  it("never refuses a change that arrives from collaboration", () => {
    const state = stateWithPrompt(STORY_INSTRUCTION_MAX_LENGTH);

    expect(
      keepsAgentPromptsWithinLimit(
        state.tr.insertText("b").setMeta(Y_SYNC_META, { isChangeOrigin: true }),
      ),
    ).toBe(true);
  });
});

describe("submitting an over-long prompt", () => {
  it("keeps Enter inside the prompt without asking", () => {
    const ask = vi.fn();

    expect(
      submitAgentPrompt({ state: stateWithPrompt(STORY_INSTRUCTION_MAX_LENGTH + 1), ask }),
    ).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });
});
