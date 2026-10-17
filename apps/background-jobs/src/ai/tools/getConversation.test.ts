import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { MemoryScheduling } from "#memory/scheduling";
import { CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";
import { externalActorRow, memberActorRow } from "#testFixtures/actors";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { GetConversationLive } from "./getConversationLive";

const SUBJECT = {
  memberId: "member-1",
  orgId: "org-1",
  userId: "user-1",
};
const textDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
const author = (firstName: string, lastName: string) =>
  memberActorRow({ id: `member-${firstName}`, user: { firstName, lastName } });

const ENGAGEMENT_SERVICES = Layer.mergeAll(
  MemorySchedulingNoop,
  Layer.succeed(AnalyticsService, { forSubject: () => ({ capture: () => Effect.void }) } as never),
);

const CONVERSATION_URL = `${appUrl}/circles/launch/conversation/conversation-1`;

describe("GetConversation", () => {
  it.effect("paginates one flat reply stream while preserving reply parents", () => {
    const findConversation = vi.fn(() =>
      Effect.succeed({
        id: "conversation-1",
        title: textDocument("Launch plan"),
        content: textDocument("Conversation body"),
        createdAt: new Date("2026-08-20T09:00:00.000Z"),
        counts: { commentCount: 3, eventCount: 0, updatedAt: new Date("2026-08-20T09:00:00.000Z") },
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
      ENGAGEMENT_SERVICES,
      Layer.succeed(PrismaService, {
        fileUpload: { findMany: () => Effect.succeed([]) },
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
              authorMemberId: "member-Ada",
              url: `${CONVERSATION_URL}#reply-reply-1`,
            }),
            expect.objectContaining({
              id: "reply-2",
              parentReplyId: "reply-1",
              content: "Nested reply",
              authorMemberId: "member-Grace",
              url: `${CONVERSATION_URL}#reply-reply-1-subreply-reply-2`,
            }),
          ]);
          expect(conversation).toMatchObject({
            url: CONVERSATION_URL,
            authorMemberId: "member-Ada",
            decision: {
              id: "decision-1",
              title: "Launch in September",
              content: "Launch after the readiness review.",
              resolvedByName: "Grace Hopper",
              url: CONVERSATION_URL,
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

  it.effect("does not return external actor IDs as member IDs", () => {
    const externalAuthor = externalActorRow({ id: "external-actor-1" });
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      ENGAGEMENT_SERVICES,
      Layer.succeed(PrismaService, {
        fileUpload: { findMany: () => Effect.succeed([]) },
        teamMessageBoardPost: {
          findUnique: () =>
            Effect.succeed({
              id: "conversation-1",
              title: textDocument("Launch plan"),
              content: textDocument("Conversation body"),
              createdAt: new Date("2026-08-20T09:00:00.000Z"),
              counts: {
                commentCount: 1,
                eventCount: 0,
                updatedAt: new Date("2026-08-20T09:00:00.000Z"),
              },
              author: externalAuthor,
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
          findMany: () =>
            Effect.succeed([
              {
                id: "reply-1",
                repliesToId: null,
                content: textDocument("External reply"),
                createdAt: new Date("2026-08-20T10:00:00.000Z"),
                author: externalAuthor,
              },
            ]),
        },
      } as never),
    );

    return GetConversationLive({ conversationId: "conversation-1" }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(conversation.authorMemberId).toBeNull();
          expect(conversation.replies?.[0]?.authorMemberId).toBeNull();
          expect(conversation.authorMemberId).not.toBe(externalAuthor.id);
          expect(conversation.replies?.[0]?.authorMemberId).not.toBe(externalAuthor.id);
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
      ENGAGEMENT_SERVICES,
      Layer.succeed(PrismaService, {
        teamMessageBoardPost: {
          findUnique: () =>
            Effect.succeed({
              id: "conversation-1",
              title: textDocument("Launch plan"),
              content: textDocument("Conversation body"),
              createdAt: new Date("2026-08-20T09:00:00.000Z"),
              counts: {
                commentCount: 4,
                eventCount: 0,
                updatedAt: new Date("2026-08-20T09:00:00.000Z"),
              },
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
        fileUpload: { findMany: () => Effect.succeed([]) },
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

  it.effect("continues from the first unseen reply without gaps or duplicates", () => {
    const rows = [
      {
        id: "reply-1",
        repliesToId: null,
        content: textDocument("First reply"),
        createdAt: new Date("2026-08-20T10:00:00.000Z"),
        author: author("Ada", "Lovelace"),
      },
      {
        id: "reply-2",
        repliesToId: null,
        content: textDocument("Second reply"),
        createdAt: new Date("2026-08-20T10:01:00.000Z"),
        author: author("Grace", "Hopper"),
      },
      {
        id: "reply-3",
        repliesToId: null,
        content: textDocument("Third reply"),
        createdAt: new Date("2026-08-20T10:02:00.000Z"),
        author: author("Katherine", "Johnson"),
      },
      {
        id: "reply-4",
        repliesToId: null,
        content: textDocument("Fourth reply"),
        createdAt: new Date("2026-08-20T10:03:00.000Z"),
        author: author("Dorothy", "Vaughan"),
      },
    ];
    const findReplies = vi.fn(({ cursor }: { cursor?: { id: string } }) =>
      Effect.succeed(cursor ? rows.slice(2) : rows.slice(0, 3)),
    );
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      ENGAGEMENT_SERVICES,
      Layer.succeed(PrismaService, {
        teamMessageBoardPost: {
          findUnique: () =>
            Effect.succeed({
              id: "conversation-1",
              title: textDocument("Launch plan"),
              content: textDocument("Conversation body"),
              createdAt: new Date("2026-08-20T09:00:00.000Z"),
              counts: {
                commentCount: 4,
                eventCount: 0,
                updatedAt: new Date("2026-08-20T09:00:00.000Z"),
              },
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
          findFirst: () => Effect.succeed({ id: "reply-3" }),
          findMany: findReplies,
        },
        fileUpload: { findMany: () => Effect.succeed([]) },
      } as never),
    );

    return Effect.gen(function* () {
      const firstPage = yield* GetConversationLive({
        conversationId: "conversation-1",
        replyLimit: 2,
      });
      const secondPage = yield* GetConversationLive({
        conversationId: "conversation-1",
        replyCursor: firstPage.nextReplyCursor,
        replyLimit: 2,
      });
      const firstIds = firstPage.replies?.map(({ id }) => id) ?? [];
      const secondIds = secondPage.replies?.map(({ id }) => id) ?? [];

      expect(firstPage.nextReplyCursor).toBe("reply-3");
      expect(firstIds).toEqual(["reply-1", "reply-2"]);
      expect(secondIds).toEqual(["reply-3", "reply-4"]);
      expect([...firstIds, ...secondIds]).toEqual(rows.map(({ id }) => id));
      expect(secondPage).toMatchObject({ hasMoreReplies: false });
      expect(secondPage).not.toHaveProperty("nextReplyCursor");
      expect(findReplies).toHaveBeenLastCalledWith(
        expect.objectContaining({ cursor: { id: "reply-3" }, take: 3 }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("lists embedded uploads and attachment-only reply uploads", () => {
    const findUploads = vi.fn(() =>
      Effect.succeed([
        {
          id: "asset-file",
          fileName: "plan.pdf",
          mimeType: "application/pdf",
          fileSize: 2048,
          uploadLocation: "Comment",
          locationId: "reply-1",
          commentId: "reply-1",
        },
        {
          id: "asset-image",
          fileName: "chart.png",
          mimeType: "image/png",
          fileSize: 512,
          uploadLocation: "Post",
          locationId: "conversation-1",
          commentId: null,
        },
        {
          id: "asset-rail",
          fileName: "rail.csv",
          mimeType: "text/csv",
          fileSize: 100,
          uploadLocation: "Comment",
          locationId: "reply-2",
          commentId: "reply-2",
        },
      ]),
    );
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      ENGAGEMENT_SERVICES,
      Layer.succeed(PrismaService, {
        fileUpload: { findMany: findUploads },
        teamMessageBoardPost: {
          findUnique: () =>
            Effect.succeed({
              id: "conversation-1",
              title: textDocument("Launch plan"),
              content: {
                type: "doc",
                content: [
                  { type: "paragraph", content: [{ type: "text", text: "See the chart" }] },
                  { type: "image", attrs: { id: "asset-image", title: "chart.png" } },
                ],
              },
              createdAt: new Date("2026-08-20T09:00:00.000Z"),
              counts: {
                commentCount: 2,
                eventCount: 0,
                updatedAt: new Date("2026-08-20T09:00:00.000Z"),
              },
              author: author("Ada", "Lovelace"),
              team: { emoji: "🚀", id: "circle-1", name: "Launch", slug: "launch" },
              currentDecision: null,
            }),
        },
        teamMessageBoardPostComment: {
          findMany: () =>
            Effect.succeed([
              {
                id: "reply-1",
                repliesToId: null,
                content: {
                  type: "doc",
                  content: [
                    {
                      type: "file",
                      attrs: {
                        id: "asset-file",
                        title: "plan.pdf",
                        type: "application/pdf",
                        size: 2048,
                      },
                    },
                    {
                      type: "file",
                      attrs: { id: "asset-missing", title: "gone.txt", type: "text/plain" },
                    },
                  ],
                },
                createdAt: new Date("2026-08-20T10:00:00.000Z"),
                author: author("Grace", "Hopper"),
              },
              {
                id: "reply-2",
                repliesToId: null,
                content: { type: "doc", content: [] },
                createdAt: new Date("2026-08-20T11:00:00.000Z"),
                author: author("Ada", "Lovelace"),
              },
            ]),
        },
      } as never),
    );

    return GetConversationLive({ conversationId: "conversation-1" }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(conversation.content).toBe(
            'See the chart\n\n[image "chart.png" asset:asset-image]',
          );
          expect(conversation.attachments).toEqual([
            {
              assetId: "asset-image",
              fileName: "chart.png",
              mediaCategory: "image",
              fileSize: 512,
            },
          ]);
          expect(conversation.replies).toEqual([
            expect.objectContaining({
              id: "reply-1",
              content: expect.stringContaining(
                '[file "plan.pdf" (application/pdf, 2.0 KB) asset:asset-file]',
              ),
              attachments: [
                {
                  assetId: "asset-file",
                  fileName: "plan.pdf",
                  mediaCategory: "pdf",
                  fileSize: 2048,
                },
              ],
            }),
            expect.objectContaining({
              id: "reply-2",
              content: "",
              attachments: [
                {
                  assetId: "asset-rail",
                  fileName: "rail.csv",
                  mediaCategory: "spreadsheet",
                  fileSize: 100,
                },
              ],
            }),
          ]);
          expect(findUploads).toHaveBeenCalledTimes(1);
          expect(findUploads).toHaveBeenCalledWith(
            expect.objectContaining({
              where: {
                status: "Uploaded",
                member: { organizationId: "org-1" },
                OR: [
                  {
                    id: { in: ["asset-image", "asset-file", "asset-missing"] },
                    OR: [
                      { uploadLocation: "Post", locationId: "conversation-1" },
                      { uploadLocation: "Comment", locationId: "reply-1" },
                      { uploadLocation: "Comment", locationId: "reply-2" },
                    ],
                  },
                  { commentId: "reply-1", uploadLocation: "Comment", locationId: "reply-1" },
                  { commentId: "reply-2", uploadLocation: "Comment", locationId: "reply-2" },
                ],
              },
            }),
          );
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect(
    "skips the upload lookup and returns empty attachments without attachment nodes",
    () => {
      const layer = Layer.mergeAll(
        Layer.succeed(CurrentUser, SUBJECT),
        ENGAGEMENT_SERVICES,
        Layer.succeed(PrismaService, {
          teamMessageBoardPost: {
            findUnique: () =>
              Effect.succeed({
                id: "conversation-1",
                title: textDocument("Launch plan"),
                content: textDocument("Conversation body"),
                createdAt: new Date("2026-08-20T09:00:00.000Z"),
                counts: {
                  commentCount: 0,
                  eventCount: 0,
                  updatedAt: new Date("2026-08-20T09:00:00.000Z"),
                },
                author: author("Ada", "Lovelace"),
                team: { emoji: "🚀", id: "circle-1", name: "Launch", slug: "launch" },
                currentDecision: null,
              }),
          },
        } as never),
      );

      return GetConversationLive({ conversationId: "conversation-1", includeReplies: false }).pipe(
        Effect.tap((conversation) =>
          Effect.sync(() => {
            expect(conversation.attachments).toEqual([]);
            expect(conversation).not.toHaveProperty("replies");
          }),
        ),
        Effect.provide(layer),
      );
    },
  );

  it.effect("returns a safe typed error when the conversation lookup fails", () => {
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      ENGAGEMENT_SERVICES,
      Layer.succeed(PrismaService, {
        teamMessageBoardPost: {
          findUnique: () =>
            Effect.fail({
              _tag: "DatabaseFailure",
              detail: "database credentials leaked",
            } as const),
        },
      } as never),
    );

    return Effect.gen(function* () {
      const error = yield* GetConversationLive({
        conversationId: "conversation-1",
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ToolExecutionFailedError",
        guidance:
          "This tool hit an internal Reintersect error and could not complete. This is not the user's fault; you may retry once or continue without the tool.",
      });
      expect(JSON.stringify(error)).not.toContain("database credentials leaked");
    }).pipe(Effect.provide(layer));
  });

  it.effect("points an agent chat id at ReadConversation instead of a bare not found", () => {
    const findAgentChat = vi.fn((_: unknown) => Effect.succeed({ id: "agent-chat-1" }));
    const layer = (agentChat: { id: string } | null) =>
      Layer.mergeAll(
        Layer.succeed(CurrentUser, SUBJECT),
        ENGAGEMENT_SERVICES,
        Layer.succeed(PrismaService, {
          teamMessageBoardPost: { findUnique: () => Effect.succeed(null) },
          memberAgentConversation: {
            findFirst: (args: unknown) =>
              findAgentChat(args).pipe(Effect.map((found) => (agentChat === null ? null : found))),
          },
        } as never),
      );

    return Effect.gen(function* () {
      const agentChat = yield* GetConversationLive({ conversationId: "agent-chat-1" }).pipe(
        Effect.flip,
        Effect.provide(layer({ id: "agent-chat-1" })),
      );
      const missing = yield* GetConversationLive({ conversationId: "missing-1" }).pipe(
        Effect.flip,
        Effect.provide(layer(null)),
      );

      expect(agentChat).toMatchObject({
        _tag: "ConversationNotFoundError",
        conversationId: "agent-chat-1",
        guidance: expect.stringContaining("Read it with ReadConversation"),
      });
      expect(missing).toMatchObject({
        _tag: "ConversationNotFoundError",
        guidance: expect.stringContaining("was not found or is not accessible"),
      });
      expect(findAgentChat).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "agent-chat-1",
            deletedAt: null,
            organizationId: SUBJECT.orgId,
          }),
        }),
      );
    });
  });

  it.effect("rejects a reply cursor outside the authorized conversation", () => {
    const findReplies = vi.fn(() => Effect.succeed([]));
    const findReplyCursor = vi.fn(() => Effect.succeed(null));
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      ENGAGEMENT_SERVICES,
      Layer.succeed(PrismaService, {
        teamMessageBoardPost: {
          findUnique: () =>
            Effect.succeed({
              id: "conversation-1",
              title: textDocument("Launch plan"),
              content: textDocument("Conversation body"),
              createdAt: new Date("2026-08-20T09:00:00.000Z"),
              counts: {
                commentCount: 1,
                eventCount: 0,
                updatedAt: new Date("2026-08-20T09:00:00.000Z"),
              },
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

  describe("app conversation engagement", () => {
    interface EngagementFixtureOptions {
      readonly appStreamId: string | null;
      readonly promotedAt: Date | null;
      readonly updateFails?: boolean;
    }

    const engagementFixture = ({
      appStreamId,
      promotedAt,
      updateFails = false,
    }: EngagementFixtureOptions) => {
      const post = { engagedAt: null as Date | null };
      const updateMany = vi.fn(({ data }: { data: { engagedAt: Date } }) => {
        if (updateFails) return Effect.fail({ _tag: "DatabaseFailure" } as const);

        const eligible = appStreamId !== null && promotedAt === null && post.engagedAt === null;

        if (eligible) post.engagedAt = data.engagedAt;

        return Effect.succeed({ count: eligible ? 1 : 0 });
      });
      const schedulePostExtraction = vi.fn(() => Effect.void);
      const capture = vi.fn(() => Effect.void);
      const layer = Layer.mergeAll(
        Layer.succeed(CurrentUser, SUBJECT),
        Layer.succeed(MemoryScheduling, { schedulePostExtraction } as never),
        Layer.succeed(AnalyticsService, { forSubject: () => ({ capture }) } as never),
        Layer.succeed(PrismaService, {
          teamMessageBoardPost: {
            findUnique: () =>
              Effect.sync(() => ({
                id: "conversation-1",
                title: textDocument("Deploy failed"),
                content: textDocument("Build 42 failed"),
                createdAt: new Date("2026-08-20T09:00:00.000Z"),
                counts: {
                  commentCount: 0,
                  eventCount: 0,
                  updatedAt: new Date("2026-08-20T09:00:00.000Z"),
                },
                appStreamId,
                promotedAt,
                engagedAt: post.engagedAt,
                author: author("Ada", "Lovelace"),
                team: { emoji: "🚀", id: "circle-1", name: "Launch", slug: "launch" },
                currentDecision: null,
              })),
            updateMany,
          },
          teamMessageBoardPostComment: { findMany: () => Effect.succeed([]) },
        } as never),
      );
      const read = GetConversationLive({ conversationId: "conversation-1" }).pipe(
        Effect.provide(layer),
      );

      return { capture, post, read, schedulePostExtraction, updateMany };
    };

    it.effect("engages an unpromoted app conversation once when the agent reads it", () => {
      const { capture, post, read, schedulePostExtraction, updateMany } = engagementFixture({
        appStreamId: "stream-1",
        promotedAt: null,
      });

      return Effect.gen(function* () {
        yield* read;
        yield* read;

        expect(post.engagedAt).toBeInstanceOf(Date);
        expect(updateMany).toHaveBeenCalledOnce();
        expect(updateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: {
              id: "conversation-1",
              appStreamId: { not: null },
              promotedAt: null,
              engagedAt: null,
            },
          }),
        );
        expect(schedulePostExtraction).toHaveBeenCalledOnce();
        expect(schedulePostExtraction).toHaveBeenCalledWith({ postId: "conversation-1" });
        expect(capture).toHaveBeenCalledOnce();
        expect(capture).toHaveBeenCalledWith("app_conversation_engaged", {
          stream_id: "stream-1",
          conversation_id: "conversation-1",
          signal: "agent_read",
        });
      });
    });

    it.effect("leaves a promoted app conversation untouched", () => {
      const { capture, read, schedulePostExtraction, updateMany } = engagementFixture({
        appStreamId: "stream-1",
        promotedAt: new Date("2026-08-20T09:10:00.000Z"),
      });

      return Effect.gen(function* () {
        yield* read;

        expect(updateMany).not.toHaveBeenCalled();
        expect(schedulePostExtraction).not.toHaveBeenCalled();
        expect(capture).not.toHaveBeenCalled();
      });
    });

    it.effect("leaves an ordinary conversation untouched", () => {
      const { capture, read, schedulePostExtraction, updateMany } = engagementFixture({
        appStreamId: null,
        promotedAt: null,
      });

      return Effect.gen(function* () {
        yield* read;

        expect(updateMany).not.toHaveBeenCalled();
        expect(schedulePostExtraction).not.toHaveBeenCalled();
        expect(capture).not.toHaveBeenCalled();
      });
    });

    it.effect("still returns the conversation when the engagement write fails", () => {
      const { capture, read, schedulePostExtraction } = engagementFixture({
        appStreamId: "stream-1",
        promotedAt: null,
        updateFails: true,
      });

      return Effect.gen(function* () {
        expect((yield* read).id).toBe("conversation-1");
        expect(schedulePostExtraction).not.toHaveBeenCalled();
        expect(capture).not.toHaveBeenCalled();
      });
    });
  });
});

describe("GetConversation in a connected circle", () => {
  const CIRCLE_TURN = Audience.Circle({
    circleId: "circle-1",
    allowedCircleIds: ["circle-1"],
    sourcePostId: "conversation-1",
    sourceReplyId: Option.none(),
  });

  interface ReadOptions {
    readonly audience: Audience;
    readonly connectedCircle: boolean;
  }

  const read = ({ audience, connectedCircle }: ReadOptions) => {
    const findReplies = vi.fn((_args: unknown) =>
      Effect.succeed([
        {
          id: "reply-shared",
          repliesToId: null,
          content: textDocument("Thursday works for us."),
          createdAt: new Date("2026-08-20T10:00:00.000Z"),
          author: author("Ada", "Lovelace"),
        },
      ]),
    );
    const countReplies = vi.fn((_args: unknown) => Effect.succeed(1));
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      ENGAGEMENT_SERVICES,
      Layer.succeed(PrismaService, {
        teamMessageBoardPost: {
          findUnique: () =>
            Effect.succeed({
              id: "conversation-1",
              title: textDocument("Launch plan"),
              content: textDocument("Conversation body"),
              createdAt: new Date("2026-08-20T09:00:00.000Z"),
              counts: {
                commentCount: 4,
                eventCount: 0,
                updatedAt: new Date("2026-08-20T09:00:00.000Z"),
              },
              author: author("Ada", "Lovelace"),
              team: { emoji: "🚀", id: "circle-1", name: "Launch", slug: "launch" },
              currentDecision: null,
            }),
        },
        teamMessageBoardPostComment: { findMany: findReplies, count: countReplies },
        fileUpload: { findMany: () => Effect.succeed([]) },
      } as never),
    );

    return GetConversationLive({ conversationId: "conversation-1" }).pipe(
      Effect.provideService(ToolAudience, audience),
      Effect.provideService(AgentConversationContext, { memory: { connectedCircle } } as never),
      Effect.provide(layer),
      Effect.map((conversation) => ({ conversation, countReplies, findReplies })),
    );
  };

  it.effect("returns only replies the connection shares to a circle agent turn", () =>
    Effect.gen(function* () {
      const { conversation, countReplies, findReplies } = yield* read({
        audience: CIRCLE_TURN,
        connectedCircle: true,
      });

      expect(findReplies).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining(CONNECT_SHARED_REPLY_WHERE) }),
      );
      expect(countReplies).toHaveBeenCalledWith({
        where: { postId: "conversation-1", ...CONNECT_SHARED_REPLY_WHERE },
      });
      expect(conversation.replyCount).toBe(1);
    }),
  );

  it.effect("keeps every reply for a member's own chat and an unconnected circle", () =>
    Effect.gen(function* () {
      const memberChat = yield* read({ audience: Audience.Caller(), connectedCircle: true });
      const openCircle = yield* read({ audience: CIRCLE_TURN, connectedCircle: false });

      for (const { conversation, countReplies, findReplies } of [memberChat, openCircle]) {
        expect(findReplies).toHaveBeenCalledWith(
          expect.objectContaining({ where: expect.not.objectContaining({ internal: false }) }),
        );
        expect(countReplies).not.toHaveBeenCalled();
        expect(conversation.replyCount).toBe(4);
      }
    }),
  );
});
