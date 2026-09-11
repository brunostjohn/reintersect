import { describe, expect, it } from "vitest";
import { REPLIES, SOURCE_REPLIES } from "./fixtures";
import { REACTION_PALETTES } from "./reaction-palettes";

describe("demo reply reactions", () => {
  it("gives every reply exactly one reaction drawn from the dashboard palettes", () => {
    for (const reply of [...REPLIES, ...SOURCE_REPLIES]) {
      expect(reply.reactions).toHaveLength(1);
      expect(Object.keys(REACTION_PALETTES)).toContain(reply.reactions[0].emoji);
    }
  });

  it("answers the source post with a heart", () => {
    expect(SOURCE_REPLIES[0].reactions[0].emoji).toBe("❤️");
  });
});
