import { STORY_TIMELINE_STORIES_LIMIT } from "@reintersect/zero";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { timelineMomentsRow, timelineStoryById } from "./storiesFixtures";
import {
  settleMomentBlock,
  storyMoments,
  TimelineMomentReads,
  timelineMomentBlocks,
} from "./timelineMomentReads.svelte";

const RANGE = { from: Number.NEGATIVE_INFINITY, to: Number.POSITIVE_INFINITY };

const momentsRow = (storyId: string) => timelineMomentsRow(timelineStoryById(storyId), RANGE);

describe("timelineMomentBlocks", () => {
  it("reads at most a page of stories per query, ids sorted so reordering rows doesn't re-query", () => {
    const ids = Array.makeBy(STORY_TIMELINE_STORIES_LIMIT + 3, (index) => `story-${999 - index}`);
    const blocks = timelineMomentBlocks(ids);

    expect(Array.map(blocks, ({ key }) => key)).toEqual(["block-0", "block-1"]);
    expect(blocks[0]?.storyIds).toHaveLength(STORY_TIMELINE_STORIES_LIMIT);
    expect(blocks[1]?.storyIds).toEqual(["story-947", "story-948", "story-949"]);
    expect(timelineMomentBlocks(["b", "a"])).toEqual(timelineMomentBlocks(["a", "b"]));
  });

  it("asks for nothing before a row loads", () => {
    expect(timelineMomentBlocks([])).toEqual([]);
  });
});

describe("storyMoments", () => {
  it("keeps every source with a moment and what the menu needs to open it", () => {
    const moments = storyMoments(momentsRow("story-pricing"));

    expect(Array.map(moments, ({ kind, storyId }) => ({ kind, storyId }))).toEqual([
      { kind: "agreed", storyId: "story-pricing" },
      { kind: "call", storyId: "story-pricing" },
    ]);
    expect(moments[1]?.callId).not.toBeNull();
  });
});

describe("settleMomentBlock", () => {
  it("keeps the settled block when nothing it covers changed, so rows don't redraw", () => {
    const rows = [momentsRow("story-mobile")];
    const first = settleMomentBlock({ last: undefined, rows, storyIds: ["story-mobile"] });

    expect(settleMomentBlock({ last: first, rows, storyIds: ["story-mobile"] })).toBe(first);
    expect(
      settleMomentBlock({ last: first, rows, storyIds: ["story-mobile", "story-sso"] }),
    ).not.toBe(first);
  });
});

describe("TimelineMomentReads", () => {
  it("tells a row nothing until its block settles, then its moments or none", () => {
    const reads = new TimelineMomentReads({ storyIds: () => ["story-mobile", "story-sso"] });
    const settled = settleMomentBlock({
      last: undefined,
      rows: [momentsRow("story-mobile")],
      storyIds: ["story-mobile", "story-sso"],
    });

    expect(reads.momentsFor("story-mobile")).toBeUndefined();

    const release = reads.register("block-0", { settled });

    expect(reads.momentsFor("story-mobile")?.length).toBe(6);
    expect(reads.momentsFor("story-sso")).toEqual([]);
    expect(reads.momentsFor("story-unknown")).toBeUndefined();

    release();

    expect(reads.momentsFor("story-mobile")).toBeUndefined();
  });

  it("keeps showing a story's moments from the block that last covered it", () => {
    const reads = new TimelineMomentReads({ storyIds: () => ["story-sso"] });
    const settled = settleMomentBlock({
      last: undefined,
      rows: [momentsRow("story-mobile")],
      storyIds: ["story-mobile"],
    });

    reads.register("block-3", { settled });

    expect(reads.momentsFor("story-mobile")?.length).toBe(6);
  });
});
