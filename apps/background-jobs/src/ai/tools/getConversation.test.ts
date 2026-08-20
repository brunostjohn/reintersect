import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { GetConversationLive } from "./getConversation";

const SUBJECT = {
  memberId: "member-1",
  orgId: "org-1",
  userId: "user-1",
};
const textDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
const author = (firstName: string, lastName: string) => ({
  user: { firstName, lastName },
});

describe("GetConversation", () => {
  it.effect("paginates one flat reply stream while preserving reply parents", () => {
    const findConversation = vi.fn(() =>
      Effect.succeed({
        id: "conversation-1",
        title: textDocument("Launch plan"),
        content: textDocument("Conversation body"),
        createdAt: new Date("2026-08-20T09:00:00.000Z"),
        commentCount: 3,
        author: author("Ada", "Lovelace"),
        team: {
          emoji: "🚀",
          id: "circle-1",
          name: "Launch",
          slug: "launch",
        },
        currentDecision: {
          id: "decision-1",
          titleText: "Launch in September",
          summaryText: "The team chose September.",
          document: textDocument("Launch after the readiness review."),
          createdAt: new Date("2026-08-20T09:30:00.000Z"),
          resolvedBy: { user: { firstName: "Grace", lastName: "Hopper" } },
        },
      }),
    );
    const findReplies = vi.fn(() =>
      Effect.succeed([
        {
          id: "reply-1",
          repliesToId: null,
          content: textDocument("Top-level reply"),
          createdAt: new Date("2026-08-20T10:00:00.000Z"),
          author: author("Ada", "Lovelace"),
        },
        {
          id: "reply-2",
          repliesToId: "reply-1",
          content: textDocument("Nested reply"),
          createdAt: new Date("2026-08-20T10:01:00.000Z"),
          author: author("Grace", "Hopper"),
        },
        {
          id: "reply-3",
          repliesToId: null,
          content: textDocument("Next page"),
          createdAt: new Date("2026-08-20T10:02:00.000Z"),
          author: author("Katherine", "Johnson"),
        },
      ]),
    );
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      Layer.succeed(PrismaService, {
        teamMessageBoardPost: { findUnique: findConversation },
        teamMessageBoardPostComment: { findMany: findReplies },
      } as never),
    );

    return GetConversationLive({ conversationId: "conversation-1", replyLimit: 2 }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(conversation.replies).toEqual([
            expect.objectContaining({
              id: "reply-1",
              parentReplyId: null,
              content: "Top-level reply",
            }),
            expect.objectContaining({
              id: "reply-2",
              parentReplyId: "reply-1",
              content: "Nested reply",
            }),
          ]);
          expect(conversation).toMatchObject({
            decision: {
              id: "decision-1",
              title: "Launch in September",
              content: "Launch after the readiness review.",
              resolvedByName: "Grace Hopper",
            },
            hasMoreReplies: true,
            nextReplyCursor: "reply-3",
            replyCount: 3,
          });
          expect(findReplies).toHaveBeenCalledWith(
            expect.objectContaining({
              orderBy: [{ createdAt: "asc" }, { id: "asc" }],
              take: 3,
              where: expect.not.objectContaining({ repliesToId: expect.anything() }),
            }),
          );
          expect(findConversation).toHaveBeenCalledWith(
            expect.objectContaining({
              where: {
                id: "conversation-1",
                team: expect.objectContaining({
                  orgId: "org-1",
                  teamMembers: {
                    some: expect.objectContaining({ disabled: false, memberId: "member-1" }),
                  },
                }),
              },
            }),
          );
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("includes a searched reply used as the page anchor", () => {
    const findReplyCursor = vi.fn(() => Effect.succeed({ id: "reply-3" }));
    const findReplies = vi.fn(() =>
      Effect.succeed([
        {
          id: "reply-3",
          repliesToId: "reply-1",
          content: textDocument("Matched search reply"),
          createdAt: new Date("2026-08-20T10:02:00.000Z"),
          author: author("Katherine", "Johnson"),
        },
        {
          id: "reply-4",
          repliesToId: null,
          content: textDocument("Following reply"),
          createdAt: new Date("2026-08-20T10:03:00.000Z"),
          author: author("Dorothy", "Vaughan"),
        },
      ]),
    );
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      Layer.succeed(PrismaService, {
        teamMessageBoardPost: {
          findUnique: () =>
            Effect.succeed({
              id: "conversation-1",
              title: textDocument("Launch plan"),
              content: textDocument("Conversation body"),
              createdAt: new Date("2026-08-20T09:00:00.000Z"),
              commentCount: 4,
              author: author("Ada", "Lovelace"),
              team: {
                emoji: "🚀",
                id: "circle-1",
                name: "Launch",
                slug: "launch",
              },
              currentDecision: null,
            }),
        },
        teamMessageBoardPostComment: {
          findFirst: findReplyCursor,
          findMany: findReplies,
        },
      } as never),
    );

    return GetConversationLive({
      conversationId: "conversation-1",
      replyCursor: "reply-3",
      replyLimit: 1,
    }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(conversation.replies).toEqual([
            expect.objectContaining({
              id: "reply-3",
              parentReplyId: "reply-1",
              content: "Matched search reply",
            }),
          ]);
          expect(conversation).toMatchObject({
            hasMoreReplies: true,
            nextReplyCursor: "reply-4",
          });
          expect(findReplyCursor).toHaveBeenCalledWith(
            expect.objectContaining({
              where: expect.objectContaining({ id: "reply-3", postId: "conversation-1" }),
            }),
          );
          expect(findReplies).toHaveBeenCalledWith(
            expect.objectContaining({
              cursor: { id: "reply-3" },
              take: 2,
            }),
          );
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("rejects a reply cursor outside the authorized conversation", () => {
    const findReplies = vi.fn(() => Effect.succeed([]));
    const findReplyCursor = vi.fn(() => Effect.succeed(null));
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      Layer.succeed(PrismaService, {
        teamMessageBoardPost: {
          findUnique: () =>
            Effect.succeed({
              id: "conversation-1",
              title: textDocument("Launch plan"),
              content: textDocument("Conversation body"),
              createdAt: new Date("2026-08-20T09:00:00.000Z"),
              commentCount: 1,
              author: author("Ada", "Lovelace"),
              team: {
                emoji: "🚀",
                id: "circle-1",
                name: "Launch",
                slug: "launch",
              },
              currentDecision: null,
            }),
        },
        teamMessageBoardPostComment: {
          findFirst: findReplyCursor,
          findMany: findReplies,
        },
      } as never),
    );

    return Effect.gen(function* () {
      const exit = yield* GetConversationLive({
        conversationId: "conversation-1",
        replyCursor: "reply-from-another-conversation",
      }).pipe(Effect.exit);

      expect(exit).toMatchObject({
        _tag: "Failure",
        cause: {
          _tag: "Fail",
          error: {
            _tag: "InvalidConversationReplyCursorError",
            conversationId: "conversation-1",
            cursor: "reply-from-another-conversation",
          },
        },
      });
      expect(findReplyCursor).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "reply-from-another-conversation",
            postId: "conversation-1",
          }),
        }),
      );
      expect(findReplies).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });
});
