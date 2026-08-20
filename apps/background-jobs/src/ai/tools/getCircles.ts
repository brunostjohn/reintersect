import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { withSafeToolFailure } from "#ai/tools/lib";

export const GetCircles = Tool.make("GetCircles", {
  description:
    "List the circles (team spaces) the current user belongs to in this workspace. Returns id, name, emoji, and URL slug for each circle; the id is the circleId that GetConversations expects. Does not return circle members or conversations.",
  dependencies: [CurrentUser, PrismaService],
  success: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      emoji: Schema.String,
      slug: Schema.String,
    }),
  ),
  failure: Schema.Any,
});

export const GetCirclesLive = Effect.fn("ai.GetCirclesLive")(function* (): EffectToolFn<
  typeof GetCircles
> {
  const { memberId, orgId } = yield* CurrentUser;
  const db = yield* PrismaService;

  const circles = yield* withSafeToolFailure(
    db.team.findMany({
      where: {
        orgId: orgId,
        teamMembers: {
          some: {
            memberId: memberId,
            disabled: false,
            member: { deactivated: false },
          },
        },
      },
    }),
  );

  return circles.map(({ id, name, emoji, slug }) => ({
    id,
    name,
    emoji,
    slug,
  }));
});
