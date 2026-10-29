// @vitest-environment jsdom

import type { Editor, JSONContent } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import type { StoryBlockRun, StoryEditorAdapter } from "#svelte/nodes/story/types.ts";
import { getBaseExtensions, STORY_NODE } from "@reintersect/tiptap/isomorphic";
import { getSchema } from "@tiptap/core";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import {
  createStoryEditor,
  pressKey,
} from "#svelte/editor/editorExtensions/story/storyEditorFixtures.ts";
import {
  AgentPromptKeymap,
  removeEmptyAgentPrompt,
  submitAgentPrompt,
  submitAgentPromptAt,
} from "./agentPromptKeymap.ts";
import { agentPromptPhase } from "./agentPromptState.ts";

const schema = getSchema(getBaseExtensions({ type: "story" }));

const CIRCLE_GATE = "circle:team-design";

const inline = (text: string): Array<JSONContent> => (text === "" ? [] : [{ type: "text", text }]);

const title: JSONContent = {
  type: STORY_NODE.title,
  attrs: { emoji: null },
  content: inline("Story"),
};

const paragraph = (text: string, blockId = "para-1"): JSONContent => ({
  type: "paragraph",
  attrs: { blockId },
  content: inline(text),
});

const prompt = (text: string, state: "draft" | "asked" = "draft"): JSONContent => ({
  type: STORY_NODE.agentPrompt,
  attrs: { blockId: "prompt-1", state },
  content: inline(text),
});

const section = (...content: Array<JSONContent>): JSONContent => ({
  type: STORY_NODE.privateSection,
  attrs: { blockId: "section-1", gate: CIRCLE_GATE },
  content,
});

const positionOf = (doc: Node, type: string) => {
  const positions: number[] = [];

  doc.descendants((node, pos) => {
    if (node.type.name === type) positions.push(pos);
  });

  const [first] = positions;
  if (first === undefined) throw new Error(`Missing ${type}`);

  return first;
};

const stateIn = (type: string, ...content: Array<JSONContent>) => {
  const doc = schema.nodeFromJSON({ type: "doc", content: [title, ...content] });
  const pos = positionOf(doc, type);

  return EditorState.create({ schema, doc, selection: TextSelection.create(doc, pos + 1) });
};

const typesIn = (doc: Node) => {
  const types: string[] = [];

  doc.descendants((node) => {
    types.push(node.type.name);
  });

  return types;
};

const editors: Editor[] = [];

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

const liveEditor = (ask: StoryEditorAdapter["ask"], ...content: Array<JSONContent>) => {
  const adapter: StoryEditorAdapter = {
    storyId: "story-1",
    audienceLabel: "Acme",
    useGateLabel: () => settledQuery(),
    agentNoun: {
      lower: "agent",
      lowerPlural: "agents",
      title: "Agent",
      titlePlural: "Agents",
      indefinite: "an agent",
    },
    ask,
  };
  const editor = createStoryEditor({
    content: { type: "doc", content: [title, ...content] },
    extensions: [
      AgentPromptKeymap.configure({
        contexts: new Map([[Symbol.for("@reintersect/tiptap/story-editor-adapter"), adapter]]),
      }),
    ],
  });
  const promptPos = positionOf(editor.state.doc, STORY_NODE.agentPrompt);
  const promptSize = editor.state.doc.nodeAt(promptPos)?.content.size ?? 0;

  editors.push(editor);
  editor.commands.setTextSelection(promptPos + 1 + promptSize);

  return editor;
};

const remove = (state: EditorState) => {
  const dispatched: Array<Transaction> = [];
  const handled = removeEmptyAgentPrompt(state, (tr) => {
    dispatched.push(tr);
  });

  return { handled, transaction: dispatched.at(0) };
};

describe("submitAgentPrompt", () => {
  it("asks with the prompt text, its block id and the story audience", () => {
    const ask = vi.fn();
    const state = stateIn(STORY_NODE.agentPrompt, prompt("  Summarise the pricing debate  "));

    expect(submitAgentPrompt({ state, ask })).toBe(true);
    expect(ask).toHaveBeenCalledExactlyOnceWith({
      blockId: "prompt-1",
      prompt: "Summarise the pricing debate",
      gate: null,
    });
  });

  it("asks with the gate of the private section holding the prompt", () => {
    const ask = vi.fn();
    const state = stateIn(STORY_NODE.agentPrompt, section(prompt("What did design agree?")));

    submitAgentPrompt({ state, ask });

    expect(ask).toHaveBeenCalledExactlyOnceWith({
      blockId: "prompt-1",
      prompt: "What did design agree?",
      gate: CIRCLE_GATE,
    });
  });

  it("keeps Enter inside an empty prompt without asking", () => {
    const ask = vi.fn();

    expect(submitAgentPrompt({ state: stateIn(STORY_NODE.agentPrompt, prompt("")), ask })).toBe(
      true,
    );
    expect(ask).not.toHaveBeenCalled();
  });

  it("never asks again once the prompt was asked", () => {
    const ask = vi.fn();
    const state = stateIn(STORY_NODE.agentPrompt, prompt("Summarise it", "asked"));

    expect(submitAgentPrompt({ state, ask })).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });

  it("keeps Enter inside the prompt when the host can't ask", () => {
    const state = stateIn(STORY_NODE.agentPrompt, prompt("Summarise it"));

    expect(submitAgentPrompt({ state, ask: undefined })).toBe(true);
  });

  it("leaves Enter alone outside a prompt", () => {
    const ask = vi.fn();

    expect(submitAgentPrompt({ state: stateIn("paragraph", paragraph("Body")), ask })).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("submitAgentPromptAt", () => {
  it("asks for the prompt at a node position, wherever the caret is", () => {
    const ask = vi.fn();
    const state = stateIn("paragraph", paragraph("Body"), prompt("Draft the launch plan"));

    expect(
      submitAgentPromptAt({ state, pos: positionOf(state.doc, STORY_NODE.agentPrompt), ask }),
    ).toBe(true);
    expect(ask).toHaveBeenCalledExactlyOnceWith({
      blockId: "prompt-1",
      prompt: "Draft the launch plan",
      gate: null,
    });
  });

  it("ignores a position that isn't a prompt", () => {
    const ask = vi.fn();
    const state = stateIn("paragraph", paragraph("Body"), prompt("Draft it"));

    expect(submitAgentPromptAt({ state, pos: positionOf(state.doc, "paragraph"), ask })).toBe(
      false,
    );
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("removeEmptyAgentPrompt", () => {
  it("removes an empty prompt and puts the caret at the end of the block before it", () => {
    const { handled, transaction } = remove(
      stateIn(STORY_NODE.agentPrompt, paragraph("Before"), prompt("")),
    );

    expect(handled).toBe(true);
    expect(transaction?.doc.childCount).toBe(2);
    expect(transaction ? typesIn(transaction.doc) : []).not.toContain(STORY_NODE.agentPrompt);
    expect(transaction?.selection.$from.parent.textContent).toBe("Before");
    expect(transaction?.selection.$from.parentOffset).toBe("Before".length);
  });

  it("leaves a typed prompt alone", () => {
    const { handled, transaction } = remove(stateIn(STORY_NODE.agentPrompt, prompt("Keep me")));

    expect(handled).toBe(false);
    expect(transaction).toBeUndefined();
  });

  it("swaps the only block of a private section for an empty paragraph", () => {
    const { transaction } = remove(stateIn(STORY_NODE.agentPrompt, section(prompt(""))));
    const privateSection = transaction?.doc.child(1);

    expect(privateSection?.type.name).toBe(STORY_NODE.privateSection);
    expect(privateSection?.childCount).toBe(1);
    expect(privateSection?.firstChild?.type.name).toBe("paragraph");
    expect(transaction?.selection.$from.parent.type.name).toBe("paragraph");
    expect(transaction?.selection.$from.node(1).type.name).toBe(STORY_NODE.privateSection);
  });

  it("does nothing outside a prompt", () => {
    expect(remove(stateIn("paragraph", paragraph(""))).handled).toBe(false);
  });
});

describe("agentPromptPhase", () => {
  const run = (state: StoryBlockRun["state"]): StoryBlockRun => ({ runId: "run-1", state });

  it.each([
    [false, undefined, "draft"],
    [true, undefined, "writing"],
    [false, run("queued"), "writing"],
    [false, run("writing"), "writing"],
    [true, run("failed"), "failed"],
    [false, run("applied"), "draft"],
    [true, run("undone"), "writing"],
  ] as const)("asked %s with run %o reads as %s", (asked, current, phase) => {
    expect(agentPromptPhase({ asked, run: current })).toBe(phase);
  });
});

describe("AgentPromptKeymap in an editor", () => {
  it("asks on Enter without splitting the prompt", () => {
    const ask = vi.fn();
    const editor = liveEditor(ask, prompt("Summarise the launch"));

    pressKey(editor, "Enter");

    expect(ask).toHaveBeenCalledExactlyOnceWith({
      blockId: "prompt-1",
      prompt: "Summarise the launch",
      gate: null,
    });
    expect(
      typesIn(editor.state.doc).filter((type) => type === STORY_NODE.agentPrompt),
    ).toHaveLength(1);
  });

  it("removes an empty prompt on Escape", () => {
    const editor = liveEditor(vi.fn(), paragraph("Before"), prompt(""));

    pressKey(editor, "Escape");

    expect(typesIn(editor.state.doc)).not.toContain(STORY_NODE.agentPrompt);
  });
});
