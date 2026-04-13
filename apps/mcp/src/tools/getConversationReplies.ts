import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { convertToText } from "@reintersect/tiptap/utils";
import { Array, Effect, pipe } from "effect";
import { object, widget } from "mcp-use/server";
import { z } from "zod";
import { createEffectTool } from "@/lib";
import { returnWidget } from "@/utils";

const PAGE_SIZE = 20;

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
    const { getFile } = yield* S3Service;
    const { userId } = auth.user;

    const circle = yield* db.team.findUniqueOrThrow({
      where: {
        id: circleId,
        teamMembers: {
          some: {
            member: {
              userId: userId,
              organizationId: workspaceId,
            },
          },
        },
      },
      select: {
        id: true,
        name: true,
        emoji: true,
        slug: true,
      },
    });

    yield* Effect.annotateCurrentSpan({ circle });

    const conversation = yield* db.teamMessageBoardPost.findUniqueOrThrow({
      where: {
        id: conversationId,
        team: {
          id: circleId,
          teamMembers: {
            some: {
              member: {
                userId: userId,
                organizationId: workspaceId,
              },
            },
          },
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
              teamMembers: {
                some: {
                  member: {
                    userId: userId,
                    organizationId: workspaceId,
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
            Effect.all([
              Effect.if(!!reply.author.user.image, {
                onTrue: () => getFile({ key: reply.author.user.image }),
                onFalse: () => Effect.succeed(null),
              }),
              convertToText("comments", reply.content as JSONContent),
            ]).pipe(
              Effect.andThen(([imageUrl, contentText]) => ({
                ...reply,
                author: {
                  ...reply.author,
                  user: {
                    ...reply.author.user,
                    image: imageUrl,
                  },
                },
                content: contentText,
              })),
            ),
          ),
        ),
        Effect.andThen(Effect.all),
        Effect.andThen(
          Array.map(({ replies, ...rest }) =>
            pipe(
              replies,
              Array.map((reply) =>
                Effect.all([
                  Effect.if(!!reply.author.user.image, {
                    onTrue: () => getFile({ key: reply.author.user.image }),
                    onFalse: () => Effect.succeed(null),
                  }),
                  convertToText("comments", reply.content as JSONContent),
                ]).pipe(
                  Effect.andThen(([imageUrl, contentText]) => ({
                    ...reply,
                    author: {
                      ...reply.author,
                      user: {
                        ...reply.author.user,
                        image: imageUrl,
                      },
                    },
                    content: contentText,
                  })),
                ),
              ),
              Effect.all,
              Effect.andThen((replies) => ({
                ...rest,
                replies,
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
