import { storyReactionAnchorKey } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "vitest";
import { type StoryReactionSource, storyPassageGroups } from "./passageReactionGroups";

const PASSAGE = { blockId: "block-a", exact: "ships Friday", prefix: "It ", suffix: ".", start: 3 };

const LATER = { blockId: "block-b", exact: "pricing", prefix: "", suffix: " page", start: 0 };

const reaction = (
  id: string,
  emoji: string,
  memberId: string,
  anchor: typeof PASSAGE | null = PASSAGE,
): StoryReactionSource => ({
  id,
  emoji,
  anchor,
  anchorKey: anchor === null ? "story" : storyReactionAnchorKey(anchor),
  gateKey: "story",
  member: { id: memberId, user: { id: `user-${memberId}`, name: memberId } },
});

describe("storyPassageGroups", () => {
  it("keeps the block id on the anchor so the live editor can find the passage", () => {
    const [group] = storyPassageGroups({
      reactions: [reaction("r-1", "🔥", "ada")],
      viewerKey: undefined,
    });

    expect(group.anchor).toStrictEqual(PASSAGE);
    expect(group.key).toBe(storyReactionAnchorKey(PASSAGE));
  });

  it("groups emoji per passage and marks the viewer's own reaction", () => {
    const [group] = storyPassageGroups({
      reactions: [
        reaction("r-1", "🔥", "ada"),
        reaction("r-2", "🔥", "kai"),
        reaction("r-3", "👀", "kai"),
      ],
      viewerKey: "user-kai",
    });

    expect(group.rows.map(({ emoji }) => emoji)).toStrictEqual(["🔥", "👀"]);
    expect(group.rows[0]?.actors).toHaveLength(2);
    expect(group.rows[0]?.myReactionId).toBe("r-2");
    expect(group.rows[1]?.myReactionId).toBe("r-3");
  });

  it("leaves story-level reactions to the reactions row", () => {
    expect(
      storyPassageGroups({ reactions: [reaction("r-1", "🔥", "ada", null)], viewerKey: undefined }),
    ).toStrictEqual([]);
  });

  it("orders passages by block and position and carries each passage's gate", () => {
    const gated = { ...reaction("r-2", "👀", "ada", LATER), gateKey: "circle:team-1" };
    const groups = storyPassageGroups({
      reactions: [gated, reaction("r-1", "🔥", "ada")],
      viewerKey: undefined,
    });

    expect(groups.map(({ passage }) => passage.blockId)).toStrictEqual(["block-a", "block-b"]);
    expect(groups.map(({ gate }) => gate)).toStrictEqual([null, "circle:team-1"]);
  });
});
