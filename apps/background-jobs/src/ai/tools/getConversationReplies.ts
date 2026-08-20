import type { EffectToolFn } from "@reintersect/effect/ai";
import type { JSONContent } from "@tiptap/core";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Effect, Schema } from "effect";
import { EntityId, formatDisplayName, withSafeToolFailure } from "#ai/tools/lib";

const PAGE_SIZE = 20;
const NESTED_REPLIES_LIMIT = 50;

export const GetConversationReplies = Tool.make("GetConversationReplies", {
  parameters: {
    conversationId: EntityId.pipe(
      Schema.annotations({
        description:
          "ID of the conversation whose replies to fetch, as returned by GetConversations.",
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
        description: "Maximum top-level replies per page, 1-50. Defaults to 20.",
      }),
      Schema.optional,
    ),
  },
  description:
    "List the replies (comments) on one conversation, oldest first. Each top-level reply includes its plain-text content, authorName, creation date, and any nested sub-replies inline. Paginated via hasMore and nextCursor; returns an empty page when the conversation has no replies or the id is unknown. Returns only the reply thread; for the conversation's own title and body use GetConversationContents.",
  dependencies: [CurrentUser, PrismaService],
  success: Schema.Struct({
    hasMore: Schema.Boolean,
    nextCursor: Schema.optional(Schema.String),
    replies: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        content: Schema.String,
        authorName: Schema.NullOr(Schema.String),
        createdAt: Schema.Date,
        replies: Schema.Array(
          Schema.Struct({
            id: Schema.String,
            content: Schema.String,
            authorName: Schema.NullOr(Schema.String),
            createdAt: Schema.Date,
          }),
        ),
      }),
    ),
  }),
  failure: Schema.Any,
});

export const GetConversationRepliesLive = Effect.fn("ai.GetConversationRepliesLive")(function* ({
  conversationId,
  cursor,
  limit,
}: Tool.Parameters<typeof GetConversationReplies>): EffectToolFn<typeof GetConversationReplies> {
  const { userId, orgId } = yield* CurrentUser;
  const db = yield* PrismaService;

  const pageSize = limit ?? PAGE_SIZE;

  const replies = yield* db.teamMessageBoardPostComment
    .findMany({
      where: {
        postId: conversationId,
        repliesToId: null,
        post: {
          team: {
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
      },
      select: {
        id: true,
        content: true,
        createdAt: true,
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
        replies: {
          select: {
            id: true,
            content: true,
            createdAt: true,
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
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          take: NESTED_REPLIES_LIMIT,
        },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: pageSize + 1,
      cursor: cursor ? { id: cursor } : undefined,
      skip: cursor ? 1 : 0,
    })
    .pipe(
      Effect.andThen((rows) =>
        Effect.forEach(rows, (reply) =>
          Effect.all([
            convertToPlainText("comments", reply.content as JSONContent),
            Effect.forEach(reply.replies, (nested) =>
              convertToPlainText("comments", nested.content as JSONContent).pipe(
                Effect.map((contentText) => ({
                  id: nested.id,
                  content: contentText,
                  authorName: formatDisplayName(nested.author.user),
                  createdAt: nested.createdAt,
                })),
              ),
            ),
          ]).pipe(
            Effect.map(([contentText, nestedReplies]) => ({
              id: reply.id,
              content: contentText,
              authorName: formatDisplayName(reply.author.user),
              createdAt: reply.createdAt,
              replies: nestedReplies,
            })),
          ),
        ),
      ),
      withSafeToolFailure,
    );

  const page = replies.slice(0, pageSize);

  return {
    replies: page,
    hasMore: replies.length > pageSize,
    nextCursor: replies.length > pageSize ? page.at(-1)?.id : undefined,
  };
});
