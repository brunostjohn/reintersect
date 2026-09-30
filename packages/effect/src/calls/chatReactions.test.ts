import type { CallChatReactionRow } from "#calls/chatReactions";
import { describe, expect, it } from "@effect/vitest";
import { chatMessageCustomEmojiIds } from "#calls/chatCustomEmoji";
import { summarizeReactions } from "#calls/chatReactions";

const row = (emoji: string, identity: string): CallChatReactionRow => ({
  emoji,
  participant: { identity },
});

describe("summarizeReactions", () => {
  it("groups by emoji in first-reaction order and lists who reacted", () => {
    expect(
      summarizeReactions([row("🎉", "member:a"), row("👍", "guest:g"), row("🎉", "guest:g")]),
    ).toStrictEqual([
      { emoji: "🎉", count: 2, identities: ["member:a", "guest:g"] },
      { emoji: "👍", count: 1, identities: ["guest:g"] },
    ]);
  });
});

describe("chatMessageCustomEmojiIds", () => {
  it("covers custom emoji used only by reactions", () => {
    expect(
      chatMessageCustomEmojiIds({
        body: JSON.stringify({ type: "doc", content: [] }),
        reactions: [row("custom:emoji-9", "member:a")],
      }),
    ).toStrictEqual(["emoji-9"]);
  });
});
