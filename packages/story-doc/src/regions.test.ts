import type { StoryLiveKind, StoryRegionKind } from "@reintersect/effect/schema";
import type { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate } from "@reintersect/effect/schema";
import { STORY_NODE, type StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array } from "effect";
import { bulletList, listItem, paragraph, privateSection, storyDoc, text } from "#testing/index";
import { blockRegions } from "./regions.ts";

const TEAM = circleStoryGate("team1");

const marker = (blockId: string, kind: StoryRegionKind): StoryNodeJson => ({
  type: STORY_NODE.region,
  attrs: { blockId, kind },
});

const live = (blockId: string, kind: StoryLiveKind): StoryNodeJson => ({
  type: STORY_NODE.live,
  attrs: { blockId, kind },
});

const regions = (doc: Node) =>
  Array.map(blockRegions(doc), ({ node, region }) => [node.attrs.blockId ?? "title", region]);

describe("blockRegions", () => {
  it("reads the layout a new story starts with", () => {
    const doc = storyDoc(
      "Launch",
      marker("rNow", "now"),
      paragraph("n1", text("Now.")),
      live("l1", "conversations"),
      live("l2", "decisions"),
      marker("rHist", "history"),
      paragraph("h1", text("Started.")),
    );

    expect(regions(doc)).toEqual([
      ["title", "title"],
      ["rNow", "now"],
      ["n1", "now"],
      ["l1", "live"],
      ["l2", "live"],
      ["rHist", "history"],
      ["h1", "history"],
    ]);
  });

  it("ends Now at the first block that isn't a paragraph", () => {
    const doc = storyDoc(
      "Launch",
      paragraph("b0", text("Before.")),
      marker("rNow", "now"),
      paragraph("n1", text("One.")),
      paragraph("n2", text("Two.")),
      bulletList("list", listItem("li", paragraph("lp", text("Item.")))),
      paragraph("b1", text("Body again.")),
      privateSection({ blockId: "s1", gate: TEAM }, paragraph("sp", text("Team."))),
      marker("rHist", "history"),
    );

    expect(regions(doc)).toEqual([
      ["title", "title"],
      ["b0", "body"],
      ["rNow", "now"],
      ["n1", "now"],
      ["n2", "now"],
      ["list", "body"],
      ["b1", "body"],
      ["s1", "body"],
      ["rHist", "history"],
    ]);
  });

  it("keeps live blocks live and everything after History in History", () => {
    const doc = storyDoc(
      "Launch",
      marker("rHist", "history"),
      paragraph("h1", text("One.")),
      live("l1", "activity"),
      marker("rNow", "now"),
      paragraph("h2", text("Two.")),
    );

    expect(regions(doc)).toEqual([
      ["title", "title"],
      ["rHist", "history"],
      ["h1", "history"],
      ["l1", "live"],
      ["rNow", "history"],
      ["h2", "history"],
    ]);
  });

  it("treats a story without markers as body", () => {
    expect(regions(storyDoc("Launch", paragraph("p1"), live("l1", "people")))).toEqual([
      ["title", "title"],
      ["p1", "body"],
      ["l1", "live"],
    ]);
  });
});
