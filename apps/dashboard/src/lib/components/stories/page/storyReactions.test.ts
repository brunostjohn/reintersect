import { STORY_REACTION_WHOLE_STORY_KEY } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { storyLevelReactions, storyReactionsOldestFirst } from "./storyReactions";

const reaction = (id: string, emoji: string, createdAt: number) => ({
  id,
  emoji,
  createdAt,
  anchorKey: STORY_REACTION_WHOLE_STORY_KEY,
  memberId: `member-${id}`,
});

describe("storyReactionsOldestFirst", () => {
  it("puts the newest-first query rows back in the order they were added", () => {
    const newestFirst = [
      reaction("r4", "🎉", 4),
      reaction("r3", "👍", 3),
      reaction("r2", "🎉", 2),
      reaction("r1", "👍", 1),
    ];

    expect(Array.map(storyReactionsOldestFirst(newestFirst), ({ id }) => id)).toEqual([
      "r1",
      "r2",
      "r3",
      "r4",
    ]);
  });

  it("orders reactions added in the same millisecond by id", () => {
    expect(
      Array.map(
        storyReactionsOldestFirst([reaction("rb", "👍", 5), reaction("ra", "🎉", 5)]),
        ({ id }) => id,
      ),
    ).toEqual(["ra", "rb"]);
  });

  it("keeps the story chips in first-reacted order whichever way the rows arrive", () => {
    const rows = [reaction("r1", "👍", 1), reaction("r2", "🎉", 2), reaction("r3", "👍", 3)];
    const emojiOrder = (sorted: ReadonlyArray<ReturnType<typeof reaction>>) =>
      Array.dedupe(
        Array.map(
          storyLevelReactions({ reactions: sorted, orphanedAnchorKeys: new Set() }),
          ({ emoji }) => emoji,
        ),
      );

    expect(emojiOrder(storyReactionsOldestFirst(Array.reverse(rows)))).toEqual(["👍", "🎉"]);
    expect(emojiOrder(storyReactionsOldestFirst(rows))).toEqual(["👍", "🎉"]);
  });
});
