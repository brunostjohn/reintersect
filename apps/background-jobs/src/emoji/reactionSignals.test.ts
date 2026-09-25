import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import {
  aggregateReactions,
  REACTION_SIGNAL_MAX_EMOJI,
  REACTION_SIGNAL_MAX_MEMBERS,
  reactionKeyToShortcode,
  resolveReactionEmoji,
} from "#emoji/reactionSignals";

const namesById = new Map([["emoji-1", "shipped"]]);

const SOLO_EMOJI = ["😀", "😁", "😂", "😃", "😄", "😅", "😆", "😇", "😈", "😉"];

const at = (minute: number) => new Date(Date.UTC(2026, 8, 25, 12, minute));

const prismaLayer = (findMany: unknown) =>
  Layer.succeed(PrismaService, { customEmoji: { findMany } } as never);

describe("reactionKeyToShortcode", () => {
  it("maps unicode keys to themselves and known custom keys to shortcodes", () => {
    expect(reactionKeyToShortcode("🎉", namesById)).toEqual(Option.some("🎉"));
    expect(reactionKeyToShortcode("custom:emoji-1", namesById)).toEqual(Option.some(":shipped:"));
  });

  it("drops unknown custom ids and undecodable keys", () => {
    expect(reactionKeyToShortcode("custom:emoji-9", namesById)).toEqual(Option.none());
    expect(reactionKeyToShortcode("custom:", namesById)).toEqual(Option.none());
    expect(reactionKeyToShortcode("", namesById)).toEqual(Option.none());
  });
});

describe("resolveReactionEmoji", () => {
  it.effect("does not query without custom keys", () => {
    const findMany = vi.fn(() => Effect.succeed([]));

    return Effect.gen(function* () {
      const names = yield* resolveReactionEmoji({ orgId: "org-1", keys: ["🎉", "👍"] });

      expect(names.size).toBe(0);
      expect(findMany).not.toHaveBeenCalled();
    }).pipe(Effect.provide(prismaLayer(findMany)));
  });

  it.effect("loads names for distinct custom ids within the organization", () => {
    const findMany = vi.fn(() => Effect.succeed([{ id: "emoji-1", name: "shipped" }]));

    return Effect.gen(function* () {
      const names = yield* resolveReactionEmoji({
        orgId: "org-1",
        keys: ["custom:emoji-1", "🎉", "custom:emoji-1", "custom:emoji-2"],
      });

      expect(Object.fromEntries(names)).toEqual({ "emoji-1": "shipped" });
      expect(findMany).toHaveBeenCalledWith({
        where: { organizationId: "org-1", id: { in: ["emoji-1", "emoji-2"] } },
        select: { id: true, name: true },
      });
    }).pipe(Effect.provide(prismaLayer(findMany)));
  });
});

describe("aggregateReactions", () => {
  const emojiFor = (key: string) => reactionKeyToShortcode(key, namesById);

  it("groups by emoji, counts distinct members and orders by count then first reaction", () => {
    const signals = aggregateReactions(
      [
        { key: "👍", memberId: "m-1", createdAt: at(1) },
        { key: "custom:emoji-1", memberId: "m-2", createdAt: at(5) },
        { key: "custom:emoji-1", memberId: "m-1", createdAt: at(2) },
        { key: "custom:emoji-1", memberId: "m-1", createdAt: at(6) },
        { key: "🎉", memberId: "m-3", createdAt: at(0) },
        { key: "custom:emoji-9", memberId: "m-4", createdAt: at(3) },
      ],
      emojiFor,
    );

    expect(signals).toEqual([
      { emoji: ":shipped:", count: 2, memberIds: ["m-1", "m-2"] },
      { emoji: "🎉", count: 1, memberIds: ["m-3"] },
      { emoji: "👍", count: 1, memberIds: ["m-1"] },
    ]);
  });

  it("caps emoji groups and listed members while keeping the true count", () => {
    const crowd = Array.makeBy(20, (index) => ({
      key: "👍",
      memberId: `m-${index}`,
      createdAt: at(index),
    }));
    const tail = Array.map(SOLO_EMOJI, (emoji, index) => ({
      key: emoji,
      memberId: "solo",
      createdAt: at(30 + index),
    }));
    const signals = aggregateReactions([...tail, ...crowd], emojiFor);

    expect(signals).toHaveLength(REACTION_SIGNAL_MAX_EMOJI);
    expect(signals[0]).toEqual({
      emoji: "👍",
      count: 20,
      memberIds: Array.makeBy(REACTION_SIGNAL_MAX_MEMBERS, (index) => `m-${index}`),
    });
    expect(Array.map(signals.slice(1), (signal) => signal.emoji)).toEqual(
      SOLO_EMOJI.slice(0, REACTION_SIGNAL_MAX_EMOJI - 1),
    );
  });
});
