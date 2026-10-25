import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { MemoryScheduling } from "#memory/scheduling";
import { CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";
import { externalActorRow, memberActorRow } from "#testFixtures/actors";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { circleMessagePage } from "./circleConversationMessages";
import { ReadConversationLive } from "./readConversationLive";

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

type ReadConversationOptions = Parameters<typeof ReadConversationLive>[0];

type CircleConversationReadOptions = Omit<ReadConversationOptions, "position"> & {
  readonly position?: ReadConversationOptions["position"];
};

const readConversation = ({
  position = { kind: "latest" },
  ...options
}: CircleConversationReadOptions) => ReadConversationLive({ ...options, position });

interface ReplyQuery {
  readonly select?: Readonly<Record<string, unknown>>;
  readonly where?: { readonly id?: string | { readonly in?: ReadonlyArray<string> } };
  readonly orderBy?: ReadonlyArray<{
    readonly createdAt?: "asc" | "desc";
    readonly id?: "asc" | "desc";
  }>;
  readonly cursor?: { readonly id: string };
  readonly skip?: number;
  readonly take?: number;
}

const replyFinder = <Row extends { readonly id: string; readonly createdAt?: Date }>(
  rows: ReadonlyArray<Row>,
) => {
  const queryRows = (query: ReplyQuery) => {
    const idFilter = query.where?.id;
    const filtered = rows.filter(({ id }) =>
      typeof idFilter === "string"
        ? id === idFilter
        : idFilter?.in === undefined || idFilter.in.includes(id),
    );
    const direction = query.orderBy?.[0]?.createdAt === "desc" ? -1 : 1;
    const sorted = [...filtered].sort((left, right) => {
      const timeDifference = (left.createdAt?.getTime() ?? 0) - (right.createdAt?.getTime() ?? 0);

      return direction * (timeDifference || left.id.localeCompare(right.id));
    });
    const cursorIndex = query.cursor ? sorted.findIndex(({ id }) => id === query.cursor?.id) : -1;
    const start = cursorIndex < 0 ? 0 : cursorIndex + (query.skip ?? 0);
    const selected = sorted.slice(start, query.take === undefined ? undefined : start + query.take);

    if (query.select?.id === true && Object.keys(query.select).length === 1) {
      return selected.map(({ id }) => ({ id }));
    }

    return selected;
  };
  const findMany = vi.fn((query: ReplyQuery) => Effect.succeed(queryRows(query)));
  const findFirst = vi.fn((query: ReplyQuery) =>
    Effect.succeed(queryRows({ ...query, take: 1 })[0] ?? null),
  );

  return Object.assign(findMany, { findFirst });
};

const EMPTY_RESOURCE_LEDGER = {
  postLink: { findMany: () => Effect.succeed([]) },
  postResource: { findMany: () => Effect.succeed([]) },
};

const EMPTY_MESSAGE_CONTEXT = {
  teamMessageBoardPostReaction: { findMany: () => Effect.succeed([]) },
  teamMessageBoardPostCommentReaction: { findMany: () => Effect.succeed([]) },
  postReplyHint: { findMany: () => Effect.succeed([]) },
  proactiveMessage: { findMany: () => Effect.succeed([]) },
  referenceContext: { findMany: () => Effect.succeed([]) },
};

const ENGAGEMENT_SERVICES = Layer.mergeAll(
  MemorySchedulingNoop,
  Layer.succeed(AnalyticsService, { forSubject: () => ({ capture: () => Effect.void }) } as never),
);

const CONVERSATION_URL = `${appUrl}/circles/launch/conversation/conversation-1`;

describe("ReadConversation", () => {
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
    const findReplies = replyFinder([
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
    ]);
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      ENGAGEMENT_SERVICES,
      Layer.succeed(PrismaService, {
        ...EMPTY_RESOURCE_LEDGER,
        ...EMPTY_MESSAGE_CONTEXT,
        fileUpload: { findMany: () => Effect.succeed([]) },
        teamMessageBoardPost: { findUnique: findConversation },
        teamMessageBoardPostComment: { findMany: findReplies, findFirst: findReplies.findFirst },
      } as never),
    );

    return readConversation({
      conversationId: "conversation-1",
      position: { kind: "start" },
      limit: 2,
    }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(conversation.messages).toEqual([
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
            kind: "post",
            url: CONVERSATION_URL,
            content: "Conversation body",
            authorMemberId: "member-Ada",
            decision: {
              id: "decision-1",
              title: "Launch in September",
              content: "Launch after the readiness review.",
              resolvedByName: "Grace Hopper",
              url: CONVERSATION_URL,
            },
            previous: null,
            next: { kind: "after", messageId: "reply-2" },
            messageCount: 3,
          });
          expect(findReplies).toHaveBeenCalledOnce();
          expect(findReplies).toHaveBeenCalledWith(
            expect.objectContaining({
              orderBy: [{ createdAt: "asc" }, { id: "asc" }],
              select: expect.objectContaining({ id: true, content: true }),
              take: 3,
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
        ...EMPTY_RESOURCE_LEDGER,
        ...EMPTY_MESSAGE_CONTEXT,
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

    return readConversation({ conversationId: "conversation-1" }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(conversation.authorMemberId).toBeNull();
          expect(conversation.messages?.[0]?.authorMemberId).toBeNull();
          expect(conversation.authorMemberId).not.toBe(externalAuthor.id);
          expect(conversation.messages?.[0]?.authorMemberId).not.toBe(externalAuthor.id);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("includes a searched reply used as the page anchor", () => {
    const findReplies = replyFinder([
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
    ]);
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      ENGAGEMENT_SERVICES,
      Layer.succeed(PrismaService, {
        ...EMPTY_RESOURCE_LEDGER,
        ...EMPTY_MESSAGE_CONTEXT,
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
          findMany: findReplies,
          findFirst: findReplies.findFirst,
        },
        fileUpload: { findMany: () => Effect.succeed([]) },
      } as never),
    );

    return readConversation({
      conversationId: "conversation-1",
      position: { kind: "around", messageId: "reply_reply-3" },
      limit: 1,
    }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(conversation.messages).toEqual([
            expect.objectContaining({
              id: "reply-3",
              parentReplyId: "reply-1",
              content: "Matched search reply",
            }),
          ]);
          expect(conversation).toMatchObject({
            previous: null,
            next: { kind: "after", messageId: "reply-3" },
          });
          expect(findReplies).toHaveBeenCalledTimes(2);
          expect(findReplies.findFirst).toHaveBeenCalledWith(
            expect.objectContaining({ where: expect.objectContaining({ id: "reply-3" }) }),
          );
          expect(findReplies).toHaveBeenNthCalledWith(
            1,
            expect.objectContaining({ cursor: { id: "reply-3" }, skip: 1, take: 2 }),
          );
          expect(findReplies).toHaveBeenNthCalledWith(
            2,
            expect.objectContaining({ cursor: { id: "reply-3" }, skip: 0, take: 2 }),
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
    const findReplies = replyFinder(rows);
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      ENGAGEMENT_SERVICES,
      Layer.succeed(PrismaService, {
        ...EMPTY_RESOURCE_LEDGER,
        ...EMPTY_MESSAGE_CONTEXT,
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
          findMany: findReplies,
          findFirst: findReplies.findFirst,
        },
        fileUpload: { findMany: () => Effect.succeed([]) },
      } as never),
    );

    return Effect.gen(function* () {
      const firstPage = yield* ReadConversationLive({
        conversationId: "conversation-1",
        position: { kind: "start" },
        limit: 2,
      });
      if (firstPage.next === null) throw new Error("Expected a next message position");

      const secondPage = yield* ReadConversationLive({
        conversationId: "conversation-1",
        position: firstPage.next,
        limit: 2,
      });
      const firstIds = firstPage.messages?.map(({ id }) => id) ?? [];
      const secondIds = secondPage.messages?.map(({ id }) => id) ?? [];

      expect(firstPage.next).toStrictEqual({ kind: "after", messageId: "reply-2" });
      expect(firstIds).toEqual(["reply-1", "reply-2"]);
      expect(secondIds).toEqual(["reply-3", "reply-4"]);
      expect([...firstIds, ...secondIds]).toEqual(rows.map(({ id }) => id));
      expect(secondPage.next).toBeNull();
      expect(secondPage.previous).toStrictEqual({ kind: "before", messageId: "reply-3" });
      expect(findReplies).toHaveBeenLastCalledWith(
        expect.objectContaining({ cursor: { id: "reply-2" }, skip: 1, take: 3 }),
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
    const findReplies = replyFinder([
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
    ]);
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      ENGAGEMENT_SERVICES,
      Layer.succeed(PrismaService, {
        ...EMPTY_RESOURCE_LEDGER,
        ...EMPTY_MESSAGE_CONTEXT,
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
          findMany: findReplies,
          findFirst: findReplies.findFirst,
        },
      } as never),
    );

    return readConversation({ conversationId: "conversation-1" }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(conversation.content).toBe(
            'See the chart\n\n<Image assetId="asset-image" title="chart.png" />',
          );
          expect(conversation.attachments).toEqual([
            {
              assetId: "asset-image",
              fileName: "chart.png",
              mediaCategory: "image",
              fileSize: 512,
            },
          ]);
          expect(conversation.messages).toEqual([
            expect.objectContaining({
              id: "reply-1",
              content: expect.stringContaining(
                '<FileDownload attachmentId="asset-file" label="plan.pdf" mime="application/pdf" size="2 KB" />',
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
          expect(findUploads).toHaveBeenCalledTimes(3);
          expect(findUploads).toHaveBeenNthCalledWith(
            1,
            expect.objectContaining({
              where: expect.objectContaining({ id: { in: ["asset-image"] }, status: "Uploaded" }),
            }),
          );
          expect(findUploads).toHaveBeenNthCalledWith(
            2,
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
          expect(findUploads).toHaveBeenNthCalledWith(
            3,
            expect.objectContaining({
              where: expect.objectContaining({
                id: { in: ["asset-file", "asset-missing"] },
                status: "Uploaded",
              }),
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
          ...EMPTY_RESOURCE_LEDGER,
          ...EMPTY_MESSAGE_CONTEXT,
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
          teamMessageBoardPostComment: { findMany: () => Effect.succeed([]) },
        } as never),
      );

      return readConversation({ conversationId: "conversation-1", limit: 1 }).pipe(
        Effect.tap((conversation) =>
          Effect.sync(() => {
            expect(conversation.attachments).toEqual([]);
            expect(conversation.messages).toEqual([]);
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
        ...EMPTY_RESOURCE_LEDGER,
        ...EMPTY_MESSAGE_CONTEXT,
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
      const error = yield* readConversation({ conversationId: "conversation-1" }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ToolExecutionFailedError",
        guidance:
          "This tool hit an internal Reintersect error and could not complete. This is not the user's fault; you may retry once or continue without the tool.",
      });
      expect(JSON.stringify(error)).not.toContain("database credentials leaked");
    }).pipe(Effect.provide(layer));
  });

  it.effect("checks for an authorized agent chat before reporting a missing conversation", () => {
    const findAgentChat = vi.fn(() => Effect.succeed(null));
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      ENGAGEMENT_SERVICES,
      Layer.succeed(PrismaService, {
        ...EMPTY_RESOURCE_LEDGER,
        ...EMPTY_MESSAGE_CONTEXT,
        teamMessageBoardPost: { findUnique: () => Effect.succeed(null) },
        memberAgentConversation: { findFirst: findAgentChat },
      } as never),
    );

    return Effect.gen(function* () {
      const missing = yield* readConversation({ conversationId: "missing-1" }).pipe(
        Effect.flip,
        Effect.provide(layer),
      );

      expect(missing).toMatchObject({
        _tag: "ConversationNotFoundError",
        guidance: expect.stringContaining("was not found or is not accessible"),
      });
      expect(findAgentChat).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "missing-1",
            deletedAt: null,
            organizationId: SUBJECT.orgId,
          }),
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("rejects a reply cursor outside the authorized conversation", () => {
    const findReplies = replyFinder([]);
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      ENGAGEMENT_SERVICES,
      Layer.succeed(PrismaService, {
        ...EMPTY_RESOURCE_LEDGER,
        ...EMPTY_MESSAGE_CONTEXT,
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
          findMany: findReplies,
          findFirst: findReplies.findFirst,
        },
      } as never),
    );

    return Effect.gen(function* () {
      const exit = yield* readConversation({
        conversationId: "conversation-1",
        position: { kind: "before", messageId: "reply-from-another-conversation" },
      }).pipe(Effect.exit);

      expect(exit).toMatchObject({
        _tag: "Failure",
        cause: {
          _tag: "Fail",
          error: {
            _tag: "InvalidConversationMessageCursorError",
            conversationId: "conversation-1",
            cursor: "reply-from-another-conversation",
          },
        },
      });
      expect(findReplies).not.toHaveBeenCalled();
      expect(findReplies.findFirst).toHaveBeenCalledOnce();
      expect(findReplies.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "reply-from-another-conversation",
            postId: "conversation-1",
          }),
          select: { id: true },
        }),
      );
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
          ...EMPTY_RESOURCE_LEDGER,
          ...EMPTY_MESSAGE_CONTEXT,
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
      const read = readConversation({ conversationId: "conversation-1" }).pipe(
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

describe("ReadConversation in a connected circle", () => {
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
        ...EMPTY_RESOURCE_LEDGER,
        ...EMPTY_MESSAGE_CONTEXT,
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

    return readConversation({ conversationId: "conversation-1" }).pipe(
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
      expect(findReplies).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining(PUBLISHED_COMMENT) }),
      );
      expect(countReplies).toHaveBeenCalledWith({
        where: { postId: "conversation-1", ...CONNECT_SHARED_REPLY_WHERE },
      });
      expect(conversation.messageCount).toBe(1);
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
        expect(findReplies).toHaveBeenCalledWith(
          expect.objectContaining({ where: expect.objectContaining(PUBLISHED_COMMENT) }),
        );
        expect(countReplies).not.toHaveBeenCalled();
        expect(conversation.messageCount).toBe(4);
      }
    }),
  );
});

describe("circle conversation message pages", () => {
  it.effect("fills an around page from older replies near the end", () => {
    const rows = [
      { id: "reply-1", createdAt: new Date("2026-08-20T10:00:00.000Z") },
      { id: "reply-2", createdAt: new Date("2026-08-20T10:01:00.000Z") },
      { id: "reply-3", createdAt: new Date("2026-08-20T10:02:00.000Z") },
      { id: "reply-4", createdAt: new Date("2026-08-20T10:03:00.000Z") },
      { id: "reply-5", createdAt: new Date("2026-08-20T10:04:00.000Z") },
      { id: "reply-6", createdAt: new Date("2026-08-20T10:05:00.000Z") },
      { id: "reply-7", createdAt: new Date("2026-08-20T10:06:00.000Z") },
    ];
    const findReplies = replyFinder(rows);

    return circleMessagePage({
      conversationId: "conversation-1",
      position: { kind: "around", messageId: "reply-6" },
      limit: 5,
      circleWhere: {},
      replyScope: {},
    }).pipe(
      Effect.provideService(PrismaService, {
        teamMessageBoardPostComment: {
          findMany: findReplies,
          findFirst: findReplies.findFirst,
        },
      } as never),
      Effect.tap((page) =>
        Effect.sync(() => {
          expect(page.rows.map(({ id }) => id)).toEqual([
            "reply-3",
            "reply-4",
            "reply-5",
            "reply-6",
            "reply-7",
          ]);
          expect(page).toMatchObject({
            previous: { kind: "before", messageId: "reply-3" },
            next: null,
          });
          expect(findReplies).toHaveBeenNthCalledWith(
            1,
            expect.objectContaining({
              cursor: { id: "reply-6" },
              skip: 1,
              take: 6,
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            }),
          );
          expect(findReplies).toHaveBeenNthCalledWith(
            2,
            expect.objectContaining({
              cursor: { id: "reply-6" },
              skip: 0,
              take: 4,
              orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            }),
          );
        }),
      ),
    );
  });

  it.effect("keeps a one-message around page anchored near the end", () => {
    const rows = [
      { id: "reply-1", createdAt: new Date("2026-08-20T10:00:00.000Z") },
      { id: "reply-2", createdAt: new Date("2026-08-20T10:01:00.000Z") },
      { id: "reply-3", createdAt: new Date("2026-08-20T10:02:00.000Z") },
    ];
    const findReplies = replyFinder(rows);

    return circleMessagePage({
      conversationId: "conversation-1",
      position: { kind: "around", messageId: "reply-3" },
      limit: 1,
      circleWhere: {},
      replyScope: {},
    }).pipe(
      Effect.provideService(PrismaService, {
        teamMessageBoardPostComment: {
          findMany: findReplies,
          findFirst: findReplies.findFirst,
        },
      } as never),
      Effect.tap((page) =>
        Effect.sync(() => {
          expect(page.rows.map(({ id }) => id)).toEqual(["reply-3"]);
          expect(page).toMatchObject({
            previous: { kind: "before", messageId: "reply-3" },
            next: null,
          });
          expect(findReplies).toHaveBeenNthCalledWith(
            1,
            expect.objectContaining({ cursor: { id: "reply-3" }, skip: 1, take: 2 }),
          );
          expect(findReplies).toHaveBeenNthCalledWith(
            2,
            expect.objectContaining({ cursor: { id: "reply-3" }, skip: 0, take: 2 }),
          );
        }),
      ),
    );
  });
});
