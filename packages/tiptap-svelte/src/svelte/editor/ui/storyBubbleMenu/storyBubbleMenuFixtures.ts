import type { JSONContent } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import type { StoryEditorAdapter, StoryGateChoice } from "#svelte/nodes/story/types.ts";
import { getBaseExtensions, STORY_NODE } from "@reintersect/tiptap/isomorphic";
import { textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { getSchema } from "@tiptap/core";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import {
  CIRCLE_GATE,
  gateMark,
  storyDocument,
} from "#svelte/editor/editorExtensions/story/storyEditorFixtures.ts";
import { STORY_FIXTURE_GATES } from "#svelte/nodes/story/storiesFixtures.ts";

interface SelectingOptions {
  readonly content: ReadonlyArray<JSONContent>;
  readonly from: string;
  readonly to?: string;
}

const schema = getSchema(getBaseExtensions({ type: "story" }));

export const BUBBLE_ADAPTER: StoryEditorAdapter = {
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
  react: () => undefined,
  steer: () => undefined,
  narrowGate: () => undefined,
  useGateChoices: () => settledQuery<ReadonlyArray<StoryGateChoice>>([]),
};

export const block = (blockId: string, ...content: JSONContent[]): JSONContent => ({
  type: "paragraph",
  attrs: { blockId },
  content,
});

export const GATED_BLOCK = block(
  "para-gated",
  textNode("We ship on Friday. "),
  textNode("Pricing stays at the founder rate", [gateMark(CIRCLE_GATE)]),
  textNode(" until March."),
);

export const NESTED_GATE_STORY = storyDocument({
  type: STORY_NODE.privateSection,
  attrs: { gate: STORY_FIXTURE_GATES.circle, blockId: "block-nested-section" },
  content: [
    block(
      "block-nested",
      textNode("Design reviews the launch copy on Thursday. "),
      textNode("Grace's offer is still being signed.", [gateMark(STORY_FIXTURE_GATES.pair)]),
    ),
  ],
});

export const PUBLIC_BLOCK = block(
  "para-public",
  textNode("We ship the beta to forty teams on Friday."),
);

const textRange = (doc: Node, needle: string) => {
  const ranges: { from: number; to: number }[] = [];

  doc.descendants((node, pos) => {
    const index = node.isText ? (node.text ?? "").indexOf(needle) : -1;

    if (index >= 0) ranges.push({ from: pos + index, to: pos + index + needle.length });
  });

  const [first] = ranges;
  if (first === undefined) throw new Error(`Missing "${needle}"`);

  return first;
};

export const selecting = ({ content, from, to = from }: SelectingOptions) => {
  const doc = schema.nodeFromJSON(storyDocument(...content));
  const selection = TextSelection.create(doc, textRange(doc, from).from, textRange(doc, to).to);

  return EditorState.create({ schema, doc, selection });
};
