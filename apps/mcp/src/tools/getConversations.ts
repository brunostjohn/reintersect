import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { convertToText } from "@reintersect/tiptap/utils";
import { Array, Effect } from "effect";
import { object, widget } from "mcp-use/server";
import z from "zod";
import { createEffectTool } from "@/lib";
import { returnWidget } from "@/utils";

const PAGE_SIZE = 20;

export const GetConversations = createEffectTool(
  {
    name: "get-conversations",
    title: "Get Conversations",
    description: "Get some conversations in a circle in a given workspace",
    schema: z.object({
      workspaceId: z.string().describe("ID of the workspace to get conversations for"),
      circleId: z.string().describe("ID of the circle to get conversations for"),
      cursor: z
        .string()
        .optional()
        .describe(
          "Cursor to get the next page of conversations. If not provided, the first page will be returned.",
        ),
      returnWidget,
    }),
    widget: {
      name: "get-conversations-result",
      invoking: "Fetching conversations...",
      invoked: "Conversations fetched.",
    },
  },
  Effect.fn("tool.getConversations")(function* (
    { workspaceId, circleId, cursor, returnWidget },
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

    const conversations = yield* db.teamMessageBoardPost
      .findMany({
        where: {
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
          aiGeneratedSummary: true,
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
          createdAt: true,
        },
        orderBy: {
          createdAt: "desc",
        },
        take: PAGE_SIZE + 1,
        cursor: cursor ? { id: cursor } : undefined,
      })
      .pipe(
        Effect.map(
          Array.map(({ id, title, author, createdAt, aiGeneratedSummary }) =>
            Effect.all([
              Effect.if(!!author.user.image, {
                onTrue: () => getFile({ key: author.user.image }),
                onFalse: () => Effect.succeed(null),
              }),
              convertToText("title", title as JSONContent),
            ]).pipe(
              Effect.andThen(([imageUrl, titleText]) => ({
                id,
                title: titleText,
                author: { ...author, user: { ...author.user, image: imageUrl } },
                createdAt,
                aiGeneratedSummary,
              })),
            ),
          ),
        ),
        Effect.andThen(Effect.all),
      );

    yield* Effect.logDebug({ conversations }, "Conversations fetched");

    return yield* Effect.if(returnWidget, {
      onTrue: () =>
        Effect.sync(() =>
          widget({
            props: {
              conversations: conversations.slice(0, PAGE_SIZE),
              workspaceId,
              circleId,
              circle,
            },
            metadata: {
              hasMore: conversations.length > PAGE_SIZE,
              nextCursor:
                conversations.length > PAGE_SIZE ? conversations[PAGE_SIZE]?.id : undefined,
            },
          }),
        ),
      onFalse: () =>
        Effect.succeed(
          object({
            conversations: conversations.slice(0, PAGE_SIZE),
            hasMore: conversations.length > PAGE_SIZE,
            nextCursor: conversations.length > PAGE_SIZE ? conversations[PAGE_SIZE]?.id : undefined,
          }),
        ),
    });
  }),
);
