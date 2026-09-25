import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { collectShortcodes } from "#emoji/customEmojiLegend";
import {
  loadCustomEmojiNames,
  reactionEmojiLabel,
  UNKNOWN_CUSTOM_EMOJI_LABEL,
} from "./recentActivityEmoji";

const NAMES = new Map([["emoji-1", "shipitnow"]]);

describe("reactionEmojiLabel", () => {
  it("passes a unicode reaction through", () => {
    expect(reactionEmojiLabel("🔥", NAMES)).toBe("🔥");
  });

  it("names a custom reaction by its shortcode", () => {
    expect(reactionEmojiLabel("custom:emoji-1", NAMES)).toBe(":shipitnow:");
  });

  it("marks a custom reaction it cannot name", () => {
    expect(reactionEmojiLabel("custom:emoji-gone", NAMES)).toBe(UNKNOWN_CUSTOM_EMOJI_LABEL);
    expect(UNKNOWN_CUSTOM_EMOJI_LABEL).toBe("[custom emoji]");
    expect(collectShortcodes([UNKNOWN_CUSTOM_EMOJI_LABEL])).toEqual([]);
  });
});

describe("loadCustomEmojiNames", () => {
  it.effect("looks up only the custom emoji behind reactions in the workspace", () => {
    const findMany = vi.fn(() => Effect.succeed([{ id: "emoji-1", name: "shipitnow" }]));

    return loadCustomEmojiNames({
      orgId: "org-1",
      items: [
        {
          kind: "reactionGiven",
          target: { type: "post", id: "post-1" },
          emoji: "custom:emoji-1",
          at: 2,
        },
        { kind: "reactionGiven", target: { type: "post", id: "post-1" }, emoji: "🔥", at: 1 },
        { kind: "postViewed", postId: "post-1", at: 0 },
      ],
    }).pipe(
      Effect.tap((names) =>
        Effect.sync(() => {
          expect(names).toEqual(NAMES);
          expect(findMany).toHaveBeenCalledWith({
            where: { organizationId: "org-1", id: { in: ["emoji-1"] } },
            select: { id: true, name: true },
          });
        }),
      ),
      Effect.provide(Layer.succeed(PrismaService, { customEmoji: { findMany } } as never)),
    );
  });
});
