import type { EffectToolFn } from "@reintersect/effect/ai";
import type { JSONContent } from "@tiptap/core";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Effect, Schema } from "effect";
import { EntityId, formatDisplayName, withSafeToolFailure } from "#ai/tools/lib";

const PAGE_SIZE = 20;

export const GetConversations = Tool.make("GetConversations", {
  parameters: {
    circleId: EntityId.pipe(
      Schema.annotations({
        description: "ID of the circle to list conversations from, as returned by GetCircles.",
      }),
    ),
    cursor: Schema.String.pipe(
      Schema.annotations({
        description:
          "Pagination cursor: pass the nextCursor from the previous call to fetch the next page. Omit for the first page.",
      }),
      Schema.optional,
    ),
    limit: Schema.Int.pipe(
      Schema.between(1, 50),
      Schema.annotations({
        description: "Maximum conversations per page, 1-50. Defaults to 20.",
      }),
      Schema.optional,
    ),
  },
  description:
    "List conversations (message-board posts) in one circle, newest first. Each result is a summary: id, plain-text title, an AI-generated summary when available, authorName, and creation date. Paginated: returns up to limit results plus hasMore and nextCursor. Does not include a conversation's body or replies — pass a returned id to GetConversationContents or GetConversationReplies for those.",
  dependencies: [CurrentUser, PrismaService],
  success: Schema.Struct({
    conversations: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        title: Schema.String,
        summary: Schema.NullOr(Schema.String),
        authorName: Schema.NullOr(Schema.String),
        createdAt: Schema.Date,
      }),
    ),
    hasMore: Schema.Boolean,
    nextCursor: Schema.optional(Schema.String),
  }),
  failure: Schema.Any,
});

export const GetConversationsLive = Effect.fn("ai.GetConversationsLive")(function* ({
  circleId,
  cursor,
  limit,
}: Tool.Parameters<typeof GetConversations>): EffectToolFn<typeof GetConversations> {
  const { userId, orgId } = yield* CurrentUser;
  const db = yield* PrismaService;

  const pageSize = limit ?? PAGE_SIZE;

  const conversations = yield* db.teamMessageBoardPost
    .findMany({
      where: {
        team: {
          id: circleId,
          teamMembers: {
            some: {
              disabled: false,
              member: {
                userId: userId,
                organizationId: orgId,
                deactivated: false,
              },
            },
          },
        },
      },
      select: {
        id: true,
        title: true,
        aiGeneratedSummary: true,
        author: {
          select: {
            user: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
          },
        },
        createdAt: true,
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: pageSize + 1,
      cursor: cursor ? { id: cursor } : undefined,
      skip: cursor ? 1 : 0,
    })
    .pipe(
      Effect.andThen((rows) =>
        Effect.forEach(rows, ({ id, title, author, createdAt, aiGeneratedSummary }) =>
          convertToPlainText("title", title as JSONContent).pipe(
            Effect.map((titleText) => ({
              id,
              title: titleText,
              summary: aiGeneratedSummary,
              authorName: formatDisplayName(author.user),
              createdAt,
            })),
          ),
        ),
      ),
      withSafeToolFailure,
    );

  const page = conversations.slice(0, pageSize);

  return {
    conversations: page,
    hasMore: conversations.length > pageSize,
    nextCursor: conversations.length > pageSize ? page.at(-1)?.id : undefined,
  };
});
