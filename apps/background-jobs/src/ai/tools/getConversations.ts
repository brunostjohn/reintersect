import type { EffectToolFn } from "@reintersect/effect/ai";
import type { JSONContent } from "@tiptap/core";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Effect, Option, pipe, Schema } from "effect";
import { EntityId, formatDisplayName, withSafeToolFailure } from "#ai/tools/lib";
import { activeCircleWhere } from "#services/reintersectSearch/access";

const PAGE_SIZE = 20;

export class InvalidGetConversationsCursorError extends Schema.TaggedError<InvalidGetConversationsCursorError>()(
  "InvalidGetConversationsCursorError",
  {
    cursor: Schema.String,
    message: Schema.String,
  },
) {}

const CIRCLE_ID_DESCRIPTION =
  "Circle ID returned by GetCircles, or the circle id carried on a SearchReintersect result.";

const CircleId = EntityId.pipe(
  Schema.annotations({
    description: CIRCLE_ID_DESCRIPTION,
    jsonSchema: { type: "string", description: CIRCLE_ID_DESCRIPTION },
  }),
);

const CURSOR_DESCRIPTION =
  "The nextCursor value returned by the previous GetConversations call with the same circle selection.";

const Cursor = EntityId.pipe(
  Schema.annotations({
    description: CURSOR_DESCRIPTION,
    jsonSchema: { type: "string", description: CURSOR_DESCRIPTION },
  }),
);

export const GetConversations = Tool.make("GetConversations", {
  parameters: {
    circleIds: Schema.Array(CircleId).pipe(
      Schema.maxItems(50),
      Schema.annotations({
        description:
          "Optional circle IDs to browse. Omit to list recent conversations from every accessible circle in the current workspace.",
      }),
      Schema.optional,
    ),
    cursor: Schema.Union(
      Cursor,
      Schema.Null.pipe(
        Schema.annotations({
          description:
            "Null, which starts from the newest conversation exactly like omitting the cursor.",
        }),
      ),
    ).pipe(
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
    "Browse recent conversations newest first across the current workspace or selected circles. Use SearchReintersect instead when the user describes a topic, phrase, or name.",
  dependencies: [CurrentUser, PrismaService],
  success: Schema.Struct({
    conversations: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        title: Schema.String,
        summary: Schema.NullOr(Schema.String),
        authorName: Schema.NullOr(Schema.String),
        circle: Schema.Struct({
          emoji: Schema.String,
          id: Schema.String,
          name: Schema.String,
          slug: Schema.String,
        }),
        createdAt: Schema.Date,
        url: Schema.String,
      }),
    ),
    hasMore: Schema.Boolean,
    nextCursor: Schema.optional(Schema.String),
  }),
  failure: Schema.Any,
})
  .annotate(Tool.Title, "Get Conversations")
  .annotate(InvocationStatus, {
    invoking: "Loading conversations",
    invoked: "Loaded conversations",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const GetConversationsLive = Effect.fn("ai.GetConversationsLive")(function* ({
  circleIds,
  cursor,
  limit,
}: Tool.Parameters<typeof GetConversations>): EffectToolFn<typeof GetConversations> {
  const currentUser = yield* CurrentUser;
  const db = yield* PrismaService;

  const pageSize = limit ?? PAGE_SIZE;
  const selectedCircleIds = circleIds?.length ? Array.from(circleIds) : undefined;
  const where = {
    team: {
      ...activeCircleWhere(currentUser),
      ...(selectedCircleIds && { id: { in: selectedCircleIds } }),
    },
  };

  yield* pipe(
    cursor,
    Option.fromNullable,
    Option.match({
      onNone: () => Effect.void,
      onSome: (conversationCursor) =>
        withSafeToolFailure(
          db.teamMessageBoardPost.findFirst({
            where: { id: conversationCursor, ...where },
            select: { id: true },
          }),
        ).pipe(
          Effect.andThen(Option.fromNullable),
          Effect.asVoid,
          Effect.catchTag(
            "NoSuchElementException",
            () =>
              new InvalidGetConversationsCursorError({
                cursor: conversationCursor,
                message:
                  "The conversation cursor is invalid for this selection. Use nextCursor from the previous page with the same circle selection.",
              }),
          ),
        ),
    }),
  );

  const conversations = yield* db.teamMessageBoardPost
    .findMany({
      where,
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
                name: true,
              },
            },
          },
        },
        team: {
          select: {
            emoji: true,
            id: true,
            name: true,
            slug: true,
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
        Effect.forEach(rows, ({ id, title, author, team, createdAt, aiGeneratedSummary }) =>
          convertToPlainText("title", title as JSONContent).pipe(
            Effect.map((titleText) => ({
              id,
              title: titleText,
              summary: aiGeneratedSummary,
              authorName: formatDisplayName(author.user),
              circle: team,
              createdAt,
              url: getConversationPermalink({ origin: appUrl, postId: id, teamSlug: team.slug }),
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
