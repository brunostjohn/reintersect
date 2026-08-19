import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, pipe } from "effect";
import { object, widget } from "mcp-use/server";
import { z } from "zod";
import { activeCircleMembershipWhere, createEffectTool } from "@/lib";
import { returnWidget } from "@/utils";

const PAGE_SIZE = 20;

const resolveReplyAuthorAndContent = Effect.fn("tool.getConversationReplies.resolveReply")(
  function* <Author extends { user: { image: string | null } }>(reply: {
    author: Author;
    content: unknown;
  }) {
    const { getFile } = yield* S3Service;

    const [imageUrl, contentText] = yield* Effect.all([
      Effect.if(!!reply.author.user.image, {
        onTrue: () => getFile({ key: reply.author.user.image }),
        onFalse: () => Effect.succeed(null),
      }),
      convertToPlainText("comments", reply.content as JSONContent),
    ]);

    return {
      author: {
        ...reply.author,
        user: {
          ...reply.author.user,
          image: imageUrl,
        },
      },
      content: contentText,
    };
  },
);

export const GetConversationReplies = createEffectTool(
  {
    name: "get-conversation-replies",
    title: "Get Conversation Replies",
    description: "Get the replies to a conversation",
    schema: z.object({
      workspaceId: z.string().describe("ID of the workspace to get conversation replies for"),
      circleId: z.string().describe("ID of the circle to get conversation replies for"),
      conversationId: z.string().describe("ID of the conversation to get replies for"),
      cursor: z
        .string()
        .optional()
        .describe(
          "Cursor to get the next page of replies. If not provided, the first page will be returned.",
        ),
      returnWidget,
    }),
    widget: {
      name: "get-conversation-replies-result",
      invoking: "Fetching conversation replies...",
      invoked: "Conversation replies fetched.",
    },
  },
  Effect.fn("tool.getConversationReplies")(function* (
    { workspaceId, circleId, conversationId, cursor, returnWidget },
    { auth },
  ) {
    const db = yield* PrismaService;

    const { userId } = auth.user;

    const circle = yield* db.team.findUniqueOrThrow({
      where: {
        id: circleId,
        ...activeCircleMembershipWhere({ userId, workspaceId }),
      },
      select: {
        id: true,
        name: true,
        description: true,
        emoji: true,
        slug: true,
      },
    });

    yield* Effect.annotateCurrentSpan({ circleId: circle.id });

    const conversation = yield* db.teamMessageBoardPost.findUniqueOrThrow({
      where: {
        id: conversationId,
        team: {
          id: circleId,
          ...activeCircleMembershipWhere({ userId, workspaceId }),
        },
      },
    });

    const replies = yield* db.teamMessageBoardPostComment
      .findMany({
        where: {
          postId: conversationId,
          repliesToId: null,
          post: {
            team: {
              id: circleId,
              ...activeCircleMembershipWhere({ userId, workspaceId }),
            },
          },
        },
        select: {
          id: true,
          content: true,
          createdAt: true,
          author: {
            select: {
              id: true,
              user: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  image: true,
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
                  id: true,
                  user: {
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      image: true,
                    },
                  },
                },
              },
            },
          },
        },
        orderBy: {
          createdAt: "asc",
        },
        take: PAGE_SIZE + 1,
        cursor: cursor ? { id: cursor } : undefined,
      })
      .pipe(
        Effect.map(
          Array.map((reply) =>
            resolveReplyAuthorAndContent(reply).pipe(
              Effect.andThen((resolved) => ({ ...reply, ...resolved })),
            ),
          ),
        ),
        Effect.andThen(Effect.all),
        Effect.andThen(
          Array.map(({ replies, ...rest }) =>
            pipe(
              replies,
              Array.map((reply) =>
                resolveReplyAuthorAndContent(reply).pipe(
                  Effect.andThen((resolved) => ({ ...reply, ...resolved })),
                ),
              ),
              Effect.all,
              Effect.andThen((resolvedReplies) => ({
                ...rest,
                replies: resolvedReplies,
              })),
            ),
          ),
        ),
        Effect.andThen(Effect.all),
      );

    return yield* Effect.if(returnWidget, {
      onTrue: () =>
        Effect.sync(() =>
          widget({
            props: {
              replies: replies.slice(0, PAGE_SIZE),
              workspaceId,
              circleId,
              conversationId,
              circle,
              conversation,
            },
            metadata: {
              hasMore: replies.length > PAGE_SIZE,
              nextCursor: replies.length > PAGE_SIZE ? replies[PAGE_SIZE]?.id : undefined,
            },
          }),
        ),
      onFalse: () =>
        Effect.succeed(
          object({
            replies: replies.slice(0, PAGE_SIZE),
            hasMore: replies.length > PAGE_SIZE,
            nextCursor: replies.length > PAGE_SIZE ? replies[PAGE_SIZE]?.id : undefined,
          }),
        ),
    });
  }),
);
