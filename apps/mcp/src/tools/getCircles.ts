import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { object, widget } from "mcp-use/server";
import z from "zod";
import { createEffectTool } from "@/lib";
import { returnWidget } from "@/utils";

export const GetCircles = createEffectTool(
  {
    name: "get-circles",
    title: "Get Circles",
    description: "Get all circles that the user is a member of",
    schema: z.object({
      workspaceId: z.string().describe("ID of the workspace to get circles for"),
      returnWidget,
    }),
    widget: {
      name: "get-circles-result",
      invoking: "Fetching circles...",
      invoked: "Circles fetched.",
    },
  },
  Effect.fn("tool.getCircles")(function* ({ workspaceId, returnWidget }, { auth }) {
    const db = yield* PrismaService;
    const { userId } = auth.user;

    const circles = yield* db.team
      .findMany({
        where: {
          teamMembers: {
            some: {
              member: {
                userId: userId,
                organizationId: workspaceId,
              },
            },
          },
        },
      })
      .pipe(Effect.map(Array.map(({ id, name, emoji, slug }) => ({ id, name, emoji, slug }))));

    return yield* Effect.if(returnWidget, {
      onTrue: () =>
        Effect.sync(() =>
          widget({
            props: { circles, orgId: workspaceId },
          }),
        ),
      onFalse: () => Effect.succeed(object({ circles, orgId: workspaceId })),
    });
  }),
);
