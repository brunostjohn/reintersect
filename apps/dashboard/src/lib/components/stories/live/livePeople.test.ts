import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { STORY_PARTICIPANTS_LIMIT, storyParticipantIds } from "./livePeople";

describe("storyParticipantIds", () => {
  it("keeps the story's order, most recently active first", () => {
    expect(storyParticipantIds(["grace", "ada", "kai"])).toStrictEqual(["grace", "ada", "kai"]);
  });

  it("shows each person once", () => {
    expect(storyParticipantIds(["grace", "ada", "grace"])).toStrictEqual(["grace", "ada"]);
  });

  it("never shows more than the column allows", () => {
    const many = Array.makeBy(12, (index) => `member-${index}`);

    expect(storyParticipantIds(many)).toHaveLength(STORY_PARTICIPANTS_LIMIT);
  });

  it("is empty when the story has no participants yet", () => {
    expect(storyParticipantIds([])).toStrictEqual([]);
    expect(storyParticipantIds(undefined)).toStrictEqual([]);
  });
});
