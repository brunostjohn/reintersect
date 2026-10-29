// @vitest-environment jsdom

import type { Editor, JSONContent } from "@tiptap/core";
import type { StoryEditorAdapter } from "#svelte/nodes/story/types.ts";
import { m } from "@reintersect/copy/messages";
import { getBaseExtensions, STORY_NODE } from "@reintersect/tiptap/isomorphic";
import { textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { getSchema } from "@tiptap/core";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import {
  CIRCLE_GATE,
  createStoryEditor,
  paragraph,
  privateSection,
  storyDocument,
} from "#svelte/editor/editorExtensions/story/storyEditorFixtures.ts";
import { insertAgentPromptDraft, storyAgentSlashItems } from "./slashItem.ts";

const schema = getSchema(getBaseExtensions({ type: "story" }));

const TITLE_SIZE = "Story".length + 2;

const adapter = (ask?: StoryEditorAdapter["ask"]): StoryEditorAdapter => ({
  storyId: "story-1",
  audienceLabel: "Acme",
  useGateLabel: () => settledQuery(),
  agentNoun: {
    lower: "clanker",
    lowerPlural: "clankers",
    title: "Clanker",
    titlePlural: "Clankers",
    indefinite: "a clanker",
  },
  ask,
});

const editors: Editor[] = [];

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

const insertAt = (content: JSONContent, pos: number) => {
  const doc = schema.nodeFromJSON(content);
  const state = EditorState.create({ schema, doc, selection: TextSelection.create(doc, pos) });

  return insertAgentPromptDraft(state.tr);
};

describe("storyAgentSlashItems", () => {
  it("offers /agent only when the host can ask", () => {
    expect(storyAgentSlashItems(undefined)).toEqual([]);
    expect(storyAgentSlashItems(adapter())).toEqual([]);
    expect(storyAgentSlashItems(adapter(vi.fn()))).toHaveLength(1);
  });

  it("names the item with the agent noun and finds it by the noun or by agent", () => {
    const [item] = storyAgentSlashItems(adapter(vi.fn()));

    expect(item?.title).toBe(m.editor_stories_agent_slash_title({ agent: "Clanker" }));
    expect(item?.alias).toEqual(expect.arrayContaining(["agent", "clanker"]));
  });

  it("replaces the slash command with a draft prompt holding the caret", () => {
    const editor = createStoryEditor({
      content: storyDocument(paragraph(textNode("/agent"))),
      extensions: [],
    });
    const [item] = storyAgentSlashItems(adapter(vi.fn()));

    editors.push(editor);
    item?.command({ editor, range: { from: TITLE_SIZE + 1, to: TITLE_SIZE + 7 } });

    const prompt = editor.state.doc.child(1);

    expect(prompt.type.name).toBe(STORY_NODE.agentPrompt);
    expect(prompt.attrs.state).toBe("draft");
    expect(prompt.childCount).toBe(0);
    expect(editor.state.doc.textContent).not.toContain("/agent");
    expect(editor.state.selection.$from.parent.type.name).toBe(STORY_NODE.agentPrompt);
  });
});

describe("insertAgentPromptDraft", () => {
  it("turns the empty line under the caret into the prompt", () => {
    const tr = insertAt(storyDocument(paragraph()), TITLE_SIZE + 1);

    expect(tr.doc.childCount).toBe(2);
    expect(tr.doc.child(1).type.name).toBe(STORY_NODE.agentPrompt);
    expect(tr.selection.$from.parent.type.name).toBe(STORY_NODE.agentPrompt);
  });

  it("adds the prompt after a block that already has text", () => {
    const tr = insertAt(storyDocument(paragraph(textNode("Hello"))), TITLE_SIZE + 6);

    expect(tr.doc.child(1).textContent).toBe("Hello");
    expect(tr.doc.child(2).type.name).toBe(STORY_NODE.agentPrompt);
    expect(tr.selection.$from.parent.type.name).toBe(STORY_NODE.agentPrompt);
  });

  it("keeps the prompt inside the private section it was asked from", () => {
    const tr = insertAt(storyDocument(privateSection(CIRCLE_GATE, paragraph())), TITLE_SIZE + 2);
    const section = tr.doc.child(1);

    expect(section.type.name).toBe(STORY_NODE.privateSection);
    expect(section.firstChild?.type.name).toBe(STORY_NODE.agentPrompt);
    expect(tr.selection.$from.node(1).type.name).toBe(STORY_NODE.privateSection);
  });
});
