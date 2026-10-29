import type { StorySegmentGates } from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate } from "@reintersect/effect/schema";
import { gated, paragraph, text } from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Option } from "effect";
import { rebuildSegments } from "#stories/write/markedSegments";
import { markWholeBlock } from "#stories/write/markedText";

const TEAM = circleStoryGate("team_marked");

const AUDIENCE: StorySegmentGates = { passGate: null, sectionGate: null };

const HIDDEN = { type: STORY_NODE.hiddenInline, attrs: { id: "abcdefghijklmnopqrstuv" } };

const rebuilt = (block: StoryNodeJson, runs: ReadonlyArray<StoryNodeJson>) =>
  Option.map(
    rebuildSegments({ marked: markWholeBlock({ block, gates: AUDIENCE, firstLabel: 1 }), runs }),
    (segments) => segments.map((segment) => segment.map((node) => node.text)),
  );

describe("markWholeBlock and rebuildSegments", () => {
  it("marks every fixed run of the block, the ones at its edges too", () => {
    const block = paragraph("p1", HIDDEN, text("We ship Friday."), gated(" Team note.", TEAM));
    const marked = markWholeBlock({ block, gates: AUDIENCE, firstLabel: 1 });

    expect(marked.text).toBe("⟪1⟫We ship Friday.⟪2⟫");
    expect(marked.ownText).toBe("We ship Friday.");
    expect(marked.markers).toStrictEqual([
      { label: 1, group: 0, text: "", hidden: true },
      { label: 2, group: 1, text: " Team note.", hidden: false },
    ]);
  });

  it("puts the rewrite between the fixed runs where the model placed the markers", () => {
    const block = paragraph("p1", HIDDEN, text("We ship Friday."), gated(" Team note.", TEAM));

    expect(rebuilt(block, [text("⟪1⟫We ship on Friday.⟪2⟫")])).toStrictEqual(
      Option.some([[], ["We ship on Friday."], []]),
    );
    expect(rebuilt(block, [text("We ship on Friday.⟪1⟫⟪2⟫")])).toStrictEqual(
      Option.some([["We ship on Friday."], [], []]),
    );
  });

  it("returns nothing when the markers come back out of order", () => {
    const block = paragraph("p1", HIDDEN, text("We ship Friday."), gated(" Team note.", TEAM));

    expect(Option.isNone(rebuilt(block, [text("⟪2⟫We ship on Friday.⟪1⟫")]))).toBe(true);
  });
});
