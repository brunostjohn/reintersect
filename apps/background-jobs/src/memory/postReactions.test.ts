import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, HashMap, Layer, Option } from "effect";
import { vi } from "vitest";
import { loadPostMemoryReactions, memoryReactionFields } from "#memory/postReactions";

const at = (minute: number) => new Date(Date.UTC(2026, 8, 25, 12, minute));

interface ReactionFixture {
  readonly emoji: string;
  readonly createdAt: Date;
  readonly createdByTeamMember: { readonly memberId: string } | null;
}

const reaction = (emoji: string, memberId: string, minute: number) => ({
  emoji,
  createdAt: at(minute),
  createdByTeamMember: { memberId },
});

const agentReaction = (emoji: string, minute: number) => ({
  emoji,
  createdAt: at(minute),
  createdByTeamMember: null,
});

interface PrismaStubOptions {
  readonly commentReactions: ReadonlyArray<ReactionFixture & { commentId: string }>;
  readonly customEmoji: ReadonlyArray<{ id: string; name: string }>;
  readonly postReactions: ReadonlyArray<ReactionFixture>;
}

const prismaStub = ({ commentReactions, customEmoji, postReactions }: PrismaStubOptions) => {
  const findPostReactions = vi.fn(() => Effect.succeed(postReactions));
  const findCommentReactions = vi.fn(() => Effect.succeed(commentReactions));
  const findCustomEmoji = vi.fn(() => Effect.succeed(customEmoji));

  return {
    findCommentReactions,
    findCustomEmoji,
    findPostReactions,
    layer: Layer.succeed(PrismaService, {
      customEmoji: { findMany: findCustomEmoji },
      teamMessageBoardPostCommentReaction: { findMany: findCommentReactions },
      teamMessageBoardPostReaction: { findMany: findPostReactions },
    } as never),
  };
};

describe("loadPostMemoryReactions", () => {
  it.effect("aggregates post and reply reactions per message and names custom emoji", () => {
    const stub = prismaStub({
      postReactions: [
        reaction("🍕", "member-a", 1),
        reaction("🍕", "member-b", 2),
        reaction("🍕", "member-a", 3),
      ],
      commentReactions: [
        { ...reaction("👍", "member-a", 4), commentId: "reply-1" },
        { ...reaction("custom:emoji-1", "member-b", 5), commentId: "reply-1" },
        { ...reaction("custom:emoji-9", "member-c", 6), commentId: "reply-2" },
      ],
      customEmoji: [{ id: "emoji-1", name: "ship_it" }],
    });

    return Effect.gen(function* () {
      const loaded = yield* loadPostMemoryReactions({
        handleByMemberId: HashMap.empty(),
        memberIdentities: [],
        organizationId: "org-1",
        postId: "post-1",
        replyIds: ["reply-1", "reply-2"],
      });

      expect(Object.fromEntries(loaded.reactionsByMessage)).toEqual({
        "post-1": [{ emoji: "🍕", count: 2, memberIds: ["member-a", "member-b"] }],
        "reply-1": [
          { emoji: "👍", count: 1, memberIds: ["member-a"] },
          { emoji: ":ship_it:", count: 1, memberIds: ["member-b"] },
        ],
      });
      expect(loaded.customEmojiRefs).toEqual([{ id: "emoji-1", name: "ship_it" }]);
      expect(stub.findPostReactions).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { postId: "post-1", createdByTeamMemberId: { not: null } },
        }),
      );
      expect(stub.findCommentReactions).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            commentId: { in: ["reply-1", "reply-2"] },
            createdByTeamMemberId: { not: null },
          },
        }),
      );
    }).pipe(Effect.provide(stub.layer));
  });

  it.effect("never counts a reaction the agent left as agreement", () => {
    const stub = prismaStub({
      postReactions: [reaction("👍", "member-a", 1), agentReaction("👍", 2)],
      commentReactions: [{ ...agentReaction("🎉", 3), commentId: "reply-1" }],
      customEmoji: [],
    });

    return Effect.gen(function* () {
      const loaded = yield* loadPostMemoryReactions({
        handleByMemberId: HashMap.empty(),
        memberIdentities: [],
        organizationId: "org-1",
        postId: "post-1",
        replyIds: ["reply-1"],
      });

      expect(Object.fromEntries(loaded.reactionsByMessage)).toEqual({
        "post-1": [{ emoji: "👍", count: 1, memberIds: ["member-a"] }],
      });
    }).pipe(Effect.provide(stub.layer));
  });

  it.effect("returns nothing and never looks up custom emoji for an unreacted post", () => {
    const stub = prismaStub({ postReactions: [], commentReactions: [], customEmoji: [] });

    return Effect.gen(function* () {
      const loaded = yield* loadPostMemoryReactions({
        handleByMemberId: HashMap.empty(),
        memberIdentities: [],
        organizationId: "org-1",
        postId: "post-1",
        replyIds: [],
      });

      expect(loaded.reactionsByMessage.size).toBe(0);
      expect(loaded.customEmojiRefs).toEqual([]);
      expect(stub.findCustomEmoji).not.toHaveBeenCalled();
    }).pipe(Effect.provide(stub.layer));
  });

  it.effect("names reactors by author handle first, then by directory handle", () => {
    const stub = prismaStub({ postReactions: [], commentReactions: [], customEmoji: [] });

    return Effect.gen(function* () {
      const loaded = yield* loadPostMemoryReactions({
        handleByMemberId: HashMap.make(["member-a", "m1"]),
        memberIdentities: [
          { handle: "m2", memberId: "member-b" },
          { handle: "m9", memberId: "member-a" },
        ],
        organizationId: "org-1",
        postId: "post-1",
        replyIds: [],
      });

      expect(HashMap.get(loaded.reactorHandleByMemberId, "member-a")).toEqual(Option.some("m1"));
      expect(HashMap.get(loaded.reactorHandleByMemberId, "member-b")).toEqual(Option.some("m2"));
    }).pipe(Effect.provide(stub.layer));
  });
});

describe("memoryReactionFields", () => {
  const reactions = {
    customEmojiRefs: [],
    reactionsByMessage: new Map([
      ["post-1", [{ emoji: "👍", count: 3, memberIds: ["member-a", "member-b", "member-x"] }]],
    ]),
    reactorHandleByMemberId: HashMap.make(["member-a", "m1"], ["member-b", "m3"]),
  };

  it("names reactors by handle, drops the ones without a handle and keeps the count", () => {
    expect(memoryReactionFields({ messageId: "post-1", reactions })).toEqual({
      reactions: [{ emoji: "👍", count: 3, by: ["m1", "m3"] }],
    });
  });

  it("adds no reactions field to a message nobody reacted to", () => {
    expect(memoryReactionFields({ messageId: "reply-1", reactions })).toEqual({});
  });
});
