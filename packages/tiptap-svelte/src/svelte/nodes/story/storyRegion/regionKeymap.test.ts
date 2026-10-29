import type { JSONContent } from "@tiptap/core";
import { getBaseExtensions, STORY_NODE } from "@reintersect/tiptap/isomorphic";
import { getSchema } from "@tiptap/core";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import { holdStoryRegionBackspace, holdStoryRegionDelete } from "./regionKeymap.ts";

const schema = getSchema(getBaseExtensions({ type: "story" }));

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const region = (kind: "now" | "history"): JSONContent => ({
  type: STORY_NODE.region,
  attrs: { kind },
});

const STORY: ReadonlyArray<JSONContent> = [
  { type: STORY_NODE.title, content: [{ type: "text", text: "T" }] },
  paragraph("Intro"),
  region("now"),
  paragraph("Now text"),
  region("history"),
  paragraph("Earlier"),
];

const LIST_AFTER_REGION: ReadonlyArray<JSONContent> = [
  { type: STORY_NODE.title, content: [{ type: "text", text: "T" }] },
  region("now"),
  { type: "bulletList", content: [{ type: "listItem", content: [paragraph("Item")] }] },
];

const stateAt = (content: ReadonlyArray<JSONContent>, from: number, to = from) => {
  const doc = schema.nodeFromJSON({ type: "doc", content });

  return EditorState.create({ schema, doc, selection: TextSelection.create(doc, from, to) });
};

describe("holdStoryRegionBackspace", () => {
  it("holds Backspace at the start of the block right after a region label", () => {
    expect(holdStoryRegionBackspace(stateAt(STORY, 12))).toBe(true);
    expect(holdStoryRegionBackspace(stateAt(STORY, 23))).toBe(true);
  });

  it("lets Backspace work everywhere else", () => {
    expect(holdStoryRegionBackspace(stateAt(STORY, 13))).toBe(false);
    expect(holdStoryRegionBackspace(stateAt(STORY, 4))).toBe(false);
    expect(holdStoryRegionBackspace(stateAt(STORY, 12, 14))).toBe(false);
  });

  it("leaves list items after a region to the list keymap", () => {
    expect(holdStoryRegionBackspace(stateAt(LIST_AFTER_REGION, 7))).toBe(false);
  });
});

describe("holdStoryRegionDelete", () => {
  it("holds Delete at the end of the block right before a region label", () => {
    expect(holdStoryRegionDelete(stateAt(STORY, 9))).toBe(true);
    expect(holdStoryRegionDelete(stateAt(STORY, 20))).toBe(true);
  });

  it("lets Delete work everywhere else", () => {
    expect(holdStoryRegionDelete(stateAt(STORY, 8))).toBe(false);
    expect(holdStoryRegionDelete(stateAt(STORY, 30))).toBe(false);
  });
});
