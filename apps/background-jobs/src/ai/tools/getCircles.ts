import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { getCirclePermalink } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Schema } from "effect";
import { readableCircleWhere } from "#ai/tools/audience";
import { withSafeToolFailure } from "#ai/tools/lib";

export const GetCircles = Tool.make("GetCircles", {
  description:
    "List the circles (team spaces) the current user actively belongs to. Use this to browse the workspace or obtain circle IDs for GetConversations; use SearchReintersect when the user describes a topic or name.",
  dependencies: [CurrentUser, PrismaService],
  success: Schema.Struct({
    circles: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        name: Schema.String,
        description: Schema.NullOr(Schema.String),
        emoji: Schema.String,
        slug: Schema.String,
        url: Schema.String,
      }),
    ),
  }),
  failure: Schema.Any,
})
  .annotate(Tool.Title, "Get Circles")
  .annotate(InvocationStatus, { invoking: "Loading circles", invoked: "Loaded circles" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const GetCirclesLive = Effect.fn("ai.GetCirclesLive")(function* (): EffectToolFn<
  typeof GetCircles
> {
  const currentUser = yield* CurrentUser;
  const db = yield* PrismaService;

  const where = yield* readableCircleWhere(currentUser);
  const circles = yield* withSafeToolFailure(
    db.team.findMany({
      where,
      select: {
        id: true,
        name: true,
        description: true,
        emoji: true,
        slug: true,
      },
    }),
  );

  return {
    circles: Array.map(circles, ({ id, name, description, emoji, slug }) => ({
      id,
      name,
      description,
      emoji,
      slug,
      url: getCirclePermalink({ origin: appUrl, teamSlug: slug }),
    })),
  };
});
