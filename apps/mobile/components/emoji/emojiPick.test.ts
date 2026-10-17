/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { EmojiPick } from "./types";
import { deliveredEmoji, recentKeyOf } from "./emojiPick";

const party: EmojiPick = {
  kind: "custom",
  item: { id: "emoji-1", name: "partyparrot", aliases: [], teamId: null, uri: undefined },
};

const wave: EmojiPick = { kind: "standard", native: "👋" };

describe("deliveredEmoji", () => {
  it("delivers unicode emoji as the character on every surface", () => {
    expect(deliveredEmoji(wave, undefined)).toBe("👋");
    expect(deliveredEmoji(wave, "composer")).toBe("👋");
  });

  it("delivers custom emoji as the stored reaction key for reactions and statuses", () => {
    expect(deliveredEmoji(party, "reaction")).toBe("custom:emoji-1");
    expect(deliveredEmoji(party, "status")).toBe("custom:emoji-1");
  });

  it("delivers custom emoji to the composer as a shortcode followed by a space", () => {
    expect(deliveredEmoji(party, "composer")).toBe(":partyparrot: ");
  });
});

describe("recentKeyOf", () => {
  it("records the reaction key so recents resolve for both kinds", () => {
    expect(recentKeyOf(wave)).toBe("👋");
    expect(recentKeyOf(party)).toBe("custom:emoji-1");
  });
});
