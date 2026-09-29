import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, HashMap, HashSet, Layer, Option } from "effect";
import { vi } from "vitest";
import { decisionMessageReactions, gatherDecisionReactions } from "#decisions/gatherReactions";

const reaction = (emoji: string, memberId: string, minute: number) => ({
  emoji,
  createdAt: new Date(Date.UTC(2026, 8, 25, 12, minute)),
  createdByTeamMember: { memberId },
});

const prismaLayer = (findMany: unknown) =>
  Layer.succeed(PrismaService, { customEmoji: { findMany } } as never);

describe("gatherDecisionReactions", () => {
  it.effect("aggregates reactions per message with resolved custom emoji", () => {
    const findMany = vi.fn(() => Effect.succeed([{ id: "emoji-ship", name: "ship_it" }]));

    return Effect.gen(function* () {
      const gathered = yield* gatherDecisionReactions({
        orgId: "org-1",
        post: {
          id: "post-1",
          reactions: [
            reaction("👍", "member-1", 1),
            reaction("👍", "member-2", 2),
            reaction("custom:emoji-ship", "member-3", 3),
            reaction("custom:emoji-gone", "member-4", 4),
          ],
        },
        comments: [
          { id: "reply-1", reactions: [reaction("custom:emoji-ship", "member-1", 5)] },
          { id: "reply-2", reactions: [] },
        ],
      });

      expect(HashMap.get(gathered.signalsByMessageId, "post-1")).toEqual(
        Option.some([
          { emoji: "👍", count: 2, memberIds: ["member-1", "member-2"] },
          { emoji: ":ship_it:", count: 1, memberIds: ["member-3"] },
        ]),
      );
      expect(HashMap.get(gathered.signalsByMessageId, "reply-1")).toEqual(
        Option.some([{ emoji: ":ship_it:", count: 1, memberIds: ["member-1"] }]),
      );
      expect(HashMap.has(gathered.signalsByMessageId, "reply-2")).toBe(false);
      expect(gathered.reactorMemberIds).toEqual(["member-1", "member-2", "member-3"]);
      expect(gathered.customEmojiRefs).toEqual([{ id: "emoji-ship", name: "ship_it" }]);
      expect(findMany).toHaveBeenCalledOnce();
    }).pipe(Effect.provide(prismaLayer(findMany)));
  });

  it.effect("never counts a reaction the agent left as agreement", () => {
    const findMany = vi.fn(() => Effect.succeed([]));
    const agentReaction = {
      emoji: "👍",
      createdAt: new Date(Date.UTC(2026, 8, 25, 12, 2)),
      createdByTeamMember: null,
    };

    return Effect.gen(function* () {
      const gathered = yield* gatherDecisionReactions({
        orgId: "org-1",
        post: { id: "post-1", reactions: [reaction("👍", "member-1", 1), agentReaction] },
        comments: [{ id: "reply-1", reactions: [agentReaction] }],
      });

      expect(HashMap.get(gathered.signalsByMessageId, "post-1")).toEqual(
        Option.some([{ emoji: "👍", count: 1, memberIds: ["member-1"] }]),
      );
      expect(HashMap.has(gathered.signalsByMessageId, "reply-1")).toBe(false);
      expect(gathered.reactorMemberIds).toEqual(["member-1"]);
    }).pipe(Effect.provide(prismaLayer(findMany)));
  });

  it.effect("skips the custom emoji query when every reaction is unicode", () => {
    const findMany = vi.fn(() => Effect.succeed([]));

    return Effect.gen(function* () {
      const gathered = yield* gatherDecisionReactions({
        orgId: "org-1",
        post: { id: "post-1", reactions: [reaction("🎉", "member-1", 1)] },
        comments: [],
      });

      expect(gathered.customEmojiRefs).toEqual([]);
      expect(findMany).not.toHaveBeenCalled();
    }).pipe(Effect.provide(prismaLayer(findMany)));
  });
});

describe("decisionMessageReactions", () => {
  const signals = HashMap.make([
    "post-1",
    [{ emoji: "👍", count: 3, memberIds: ["member-1", "member-outside"] }],
  ]);

  it("keeps the count while dropping members outside the conversation", () => {
    expect(
      decisionMessageReactions({
        signals,
        messageId: "post-1",
        memberIds: HashSet.make("member-1"),
      }),
    ).toEqual({ reactions: [{ emoji: "👍", count: 3, memberIds: ["member-1"] }] });
  });

  it("returns no reactions key for a message without reactions", () => {
    expect(
      decisionMessageReactions({ signals, messageId: "reply-1", memberIds: HashSet.empty() }),
    ).toEqual({});
  });
});
