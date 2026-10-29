import {
  STORY_MERGE_NARROWER_MESSAGE,
  STORY_UNAVAILABLE_MESSAGE,
} from "@reintersect/zero/mutations";
import { Array } from "effect";
import { describe, expect, it, vi } from "vitest";
import { isStoryMergeRefusal, STORY_MERGE_SHOWN, storyMergeOptions } from "./storyMerge";

vi.mock("$app/paths", () => ({ resolve: (route: string) => route }));

describe("storyMergeOptions", () => {
  it("leaves the story being merged out of its own picker", () => {
    expect(
      storyMergeOptions({ rows: [{ id: "a" }, { id: "b" }, { id: "c" }], storyId: "b" }),
    ).toEqual([{ id: "a" }, { id: "c" }]);
  });

  it("shows at most one page even when the current story isn't in it", () => {
    const rows = Array.makeBy(STORY_MERGE_SHOWN + 1, (index) => ({ id: `story-${index}` }));

    expect(storyMergeOptions({ rows, storyId: "elsewhere" })).toHaveLength(STORY_MERGE_SHOWN);
    expect(storyMergeOptions({ rows, storyId: "story-0" })).toHaveLength(STORY_MERGE_SHOWN);
  });
});

describe("isStoryMergeRefusal", () => {
  it("recognises the server refusing a target fewer people can see", () => {
    expect(
      isStoryMergeRefusal({
        type: "app",
        message: STORY_MERGE_NARROWER_MESSAGE,
        details: { _tag: "NotAllowedException", message: STORY_MERGE_NARROWER_MESSAGE },
      }),
    ).toBe(true);
  });

  it("leaves every other failure to the error toast", () => {
    expect(isStoryMergeRefusal({ type: "app", message: STORY_UNAVAILABLE_MESSAGE })).toBe(false);
    expect(isStoryMergeRefusal({ type: "zero", message: STORY_MERGE_NARROWER_MESSAGE })).toBe(
      false,
    );
    expect(isStoryMergeRefusal(new Error(STORY_MERGE_NARROWER_MESSAGE))).toBe(false);
  });
});
