import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { convertToText } from "@reintersect/tiptap/utils";
import { Effect } from "effect";
import { object, widget } from "mcp-use/server";
import { z } from "zod";
import { createEffectTool } from "@/lib";
import { returnWidget } from "@/utils";

export const GetConversationContents = createEffectTool(
  {
    name: "get-conversation-contents",
    title: "Get Conversation Contents",
    description: "Get the contents of a conversation and how many replies it has",
    schema: z.object({
      workspaceId: z.string().describe("ID of the workspace to get conversation contents for"),
      circleId: z.string().describe("ID of the circle to get conversation contents for"),
      conversationId: z.string().describe("ID of the conversation to get contents for"),
      returnWidget,
    }),
    widget: {
      name: "get-conversation-contents-result",
      invoking: "Fetching conversation contents...",
      invoked: "Conversation contents fetched.",
    },
  },
  Effect.fn("tool.getConversationContents")(function* (
    { workspaceId, circleId, conversationId, returnWidget },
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

    const { author, title, content, createdAt, commentCount } = yield* db.teamMessageBoardPost
      .findUniqueOrThrow({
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
        select: {
          id: true,
          title: true,
          content: true,
          createdAt: true,
          commentCount: true,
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
      })
      .pipe(
        Effect.andThen((conversation) =>
          Effect.all([
            Effect.if(!!conversation.author.user.image, {
              onTrue: () => getFile({ key: conversation.author.user.image }),
              onFalse: () => Effect.succeed(null),
            }),
            convertToText("title", conversation.title as JSONContent),
            convertToText("posts", conversation.content as JSONContent),
          ]).pipe(
            Effect.andThen(([imageUrl, titleText, contentText]) => ({
              ...conversation,
              author: {
                ...conversation.author,
                user: { ...conversation.author.user, image: imageUrl },
              },
              title: titleText,
              content: contentText,
            })),
          ),
        ),
      );

    return yield* Effect.if(returnWidget, {
      onTrue: () =>
        Effect.sync(() =>
          widget({
            props: {
              id: conversationId,
              author,
              title,
              content,
              createdAt,
              replyCount: commentCount,
              workspaceId,
              circleId,
              circle: {
                id: circleId,
                name: circle.name,
                emoji: circle.emoji,
                slug: circle.slug,
              },
            },
          }),
        ),
      onFalse: () =>
        Effect.succeed(
          object({
            id: conversationId,
            author,
            title,
            content,
            createdAt,
            replyCount: commentCount,
            workspaceId,
            circleId,
          }),
        ),
    });
  }),
);
