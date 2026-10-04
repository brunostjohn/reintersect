import type { CustomEmojiRecord } from "@reintersect/tiptap-svelte";
import type { ArchiveCustomEmoji, ArchiveReaction } from "./archiveReactions";
import { describe, expect, it } from "vitest";
import { archiveReactionKey, archiveReactions } from "./archiveReactions";

const emojiRecord = (id: string, name: string): CustomEmojiRecord => ({
  id,
  name,
  teamId: null,
  src: undefined,
  srcset: undefined,
  animated: false,
  colourMap: null,
  meaning: null,
  caption: null,
  addedByMemberId: null,
  aliases: [],
  createdAt: 0,
  deletedAt: null,
});

const WORKSPACE_EMOJI = new Map([
  ["shipit", emojiRecord("emoji-1", "shipit")],
  ["party-parrot", emojiRecord("emoji-2", "party-parrot")],
]);

const CUSTOM_EMOJI: ArchiveCustomEmoji = { byName: (name) => WORKSPACE_EMOJI.get(name) };

const reaction = (name: string, unicode: string | null = null): ArchiveReaction => ({
  name,
  unicode,
  count: 1,
  sourceUserIds: ["U1"],
});

describe("archiveReactions", () => {
  it("decodes the stored reactions and drops empty counts", () => {
    const reactions = archiveReactions([
      { name: "tada", unicode: "🎉", count: 2, sourceUserIds: ["U1", "U2"] },
      { name: "parrot", unicode: null, count: 1, sourceUserIds: ["U3"] },
      { name: "gone", unicode: null, count: 0, sourceUserIds: [] },
    ]);

    expect(reactions.map(({ name }) => name)).toEqual(["tada", "parrot"]);
  });

  it("returns nothing for malformed payloads", () => {
    expect(archiveReactions({ name: "tada" })).toEqual([]);
    expect(archiveReactions(null)).toEqual([]);
  });
});

describe("archiveReactionKey", () => {
  it("keeps standard emoji as unicode", () => {
    expect(archiveReactionKey(reaction("tada", "🎉"), CUSTOM_EMOJI)).toBe("🎉");
  });

  it("resolves a custom reaction to the workspace emoji with the normalised name", () => {
    expect(archiveReactionKey(reaction("shipit"), CUSTOM_EMOJI)).toBe("custom:emoji-1");
    expect(archiveReactionKey(reaction("Party.Parrot"), CUSTOM_EMOJI)).toBe("custom:emoji-2");
  });

  it("falls back to the shortcode text when no emoji matches", () => {
    expect(archiveReactionKey(reaction("blobdance"), CUSTOM_EMOJI)).toBe(":blobdance:");
    expect(archiveReactionKey(reaction("shipit"), undefined)).toBe(":shipit:");
  });

  it("resolves a Discord server emoji by its name like a Slack one", () => {
    const discordReaction = { name: "ShipIt", unicode: null, count: 2, sourceUserIds: [] };

    expect(archiveReactionKey(discordReaction, CUSTOM_EMOJI)).toBe("custom:emoji-1");
    expect(
      archiveReactionKey({ ...discordReaction, name: "🔥", unicode: "🔥" }, CUSTOM_EMOJI),
    ).toBe("🔥");
  });

  it("falls back when the name cannot be normalised", () => {
    expect(archiveReactionKey(reaction("x"), CUSTOM_EMOJI)).toBe(":x:");
  });
});
