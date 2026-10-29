import type { JSONContent } from "@tiptap/core";
import { STORY_GATE_MARK } from "@reintersect/tiptap/isomorphic";
import {
  STORY_FIXTURE_GATES,
  storyDocument,
  storyTitleNode,
} from "#svelte/nodes/story/storiesFixtures.ts";

const CITATION = {
  type: "provenance",
  attrs: { sources: [{ kind: "post", ref: "post-pricing", quote: "Founder rate holds to March" }] },
};

const text = (value: string, ...marks: NonNullable<JSONContent["marks"]>): JSONContent =>
  marks.length === 0 ? { type: "text", text: value } : { type: "text", text: value, marks };

const gate = (value: string) => ({ type: STORY_GATE_MARK, attrs: { gate: value } });

const paragraph = (...content: Array<JSONContent>): JSONContent => ({ type: "paragraph", content });

export const CITED_GATE_STORY = storyDocument(
  storyTitleNode("Pricing"),
  paragraph(
    text("We're shipping the iOS beta to the first 40 teams on Friday."),
    text(" ", gate(STORY_FIXTURE_GATES.circle)),
    text(
      "The founder rate holds until March, so nobody gets a new invoice yet.",
      gate(STORY_FIXTURE_GATES.circle),
      CITATION,
    ),
    text(" Android follows two weeks later."),
  ),
);

export const ADJACENT_GATES_STORY = storyDocument(
  storyTitleNode("Team changes", "🧭"),
  paragraph(
    text("The launch keeps its date. "),
    text("Grace moves to payments after launch.", gate(STORY_FIXTURE_GATES.pair)),
    text(" Design hires two people in March.", gate(STORY_FIXTURE_GATES.circle)),
    text(" Everyone else keeps their tickets."),
  ),
);
