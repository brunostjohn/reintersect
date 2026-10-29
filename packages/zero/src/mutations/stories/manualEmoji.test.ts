import { describe, expect, it } from "vitest";
import { manualStoryEmoji, STORY_MANUAL_EMOJIS } from "./manualEmoji";

describe("manualStoryEmoji", () => {
  it("picks the same curated emoji for a story on client and server", () => {
    expect(manualStoryEmoji("story-1")).toBe(manualStoryEmoji("story-1"));
    expect(STORY_MANUAL_EMOJIS).toContain(manualStoryEmoji("story-1"));
  });

  it("spreads stories across the set", () => {
    const picked = new Set(
      Array.from({ length: 64 }, (_, index) => manualStoryEmoji(`story-${index}`)),
    );

    expect(picked.size).toBeGreaterThan(4);
  });
});
