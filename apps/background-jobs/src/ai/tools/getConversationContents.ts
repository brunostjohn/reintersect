import type { EffectToolFn } from "@reintersect/effect/ai";
import type { JSONContent } from "@tiptap/core";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Effect, Option, Schema } from "effect";
import { EntityId, formatDisplayName, withSafeToolFailure } from "#ai/tools/lib";

export class ConversationNotFoundError extends Schema.TaggedError<ConversationNotFoundError>()(
  "ConversationNotFoundError",
  { conversationId: Schema.String, message: Schema.String },
) {}

export const GetConversationContents = Tool.make("GetConversationContents", {
  parameters: {
    conversationId: EntityId.pipe(
      Schema.annotations({
        description: "ID of the conversation to fetch, as returned by GetConversations.",
      }),
    ),
  },
  description:
    "Fetch one conversation's full contents: plain-text title and body, authorName, creation date, and replyCount. Fails with ConversationNotFoundError when the conversation does not exist or the current user cannot access it. Does not include the replies themselves — use GetConversationReplies for the thread.",
  dependencies: [CurrentUser, PrismaService],
  success: Schema.Struct({
    id: Schema.String,
    title: Schema.String,
    content: Schema.String,
    authorName: Schema.NullOr(Schema.String),
    createdAt: Schema.Date,
    replyCount: Schema.Number,
  }),
  failure: Schema.Any,
});

export const GetConversationContentsLive = Effect.fn("ai.GetConversationContentsLive")(function* ({
  conversationId,
}: Tool.Parameters<typeof GetConversationContents>): EffectToolFn<typeof GetConversationContents> {
  const db = yield* PrismaService;
  const { userId, orgId } = yield* CurrentUser;

  const conversation = yield* withSafeToolFailure(
    db.teamMessageBoardPost.findUnique({
      where: {
        id: conversationId,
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
      select: {
        id: true,
        title: true,
        content: true,
        createdAt: true,
        commentCount: true,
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
    }),
  ).pipe(
    Effect.andThen(Option.fromNullable),
    Effect.catchTag(
      "NoSuchElementException",
      () =>
        new ConversationNotFoundError({
          conversationId,
          message: `Conversation ${conversationId} not found or not accessible. Use an id returned by GetConversations.`,
        }),
    ),
  );

  const [titleText, contentText] = yield* withSafeToolFailure(
    Effect.all([
      convertToPlainText("title", conversation.title as JSONContent),
      convertToPlainText("posts", conversation.content as JSONContent),
    ]),
  );

  return {
    id: conversation.id,
    title: titleText,
    content: contentText,
    authorName: formatDisplayName(conversation.author.user),
    createdAt: conversation.createdAt,
    replyCount: conversation.commentCount,
  };
});
