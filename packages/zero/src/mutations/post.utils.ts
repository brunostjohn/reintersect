import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option } from "effect";
import { builder } from "#builder";
import { NotAllowedException } from "#effect/errors";
import { hasTeamAccessBySession, inAccessibleTeamBySession, type SessionCtx } from "#helpers/index";
import { maxActivityId } from "#mutations/activity";

export const assertPostOwnership = Effect.fn("post.assertOwnership.client")(function* (
  postId: string,
  ctx: SessionCtx,
) {
  const tx = yield* TransactionService;

  const post = yield* tx
    .run(
      inAccessibleTeamBySession(ctx)(builder.teamMessageBoardPost.where("id", "=", postId)).one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));

  if (post.authorId !== ctx.memberId) {
    return yield* new NotAllowedException({ message: "You can only modify your own posts" });
  }

  return post;
});

interface AssertPostDeletableOptions {
  post: { authorId: string; teamId: string };
  ctx: SessionCtx;
}

export const assertPostDeletable = Effect.fn("post.assertDeletable.client")(function* ({
  post,
  ctx,
}: AssertPostDeletableOptions) {
  const tx = yield* TransactionService;

  if (post.authorId === ctx.memberId) return;

  const circleMembers = builder.teamMember.where("teamId", "=", post.teamId);
  const moderator = yield* tx.run(hasTeamAccessBySession(ctx, "admin")(circleMembers).one());

  if (moderator === undefined) {
    return yield* new NotAllowedException({
      message: "Only the author or a circle admin can delete this post",
    });
  }
});

interface AdjustTeamCountersOptions {
  teamId: string;
  postDelta: number;
  eventDelta: number;
  activityId?: string;
}

export const adjustLockedTeamCounters = Effect.fn("post.adjustLockedTeamCounters.client")(
  function* ({ teamId, postDelta, eventDelta, activityId }: AdjustTeamCountersOptions) {
    const tx = yield* TransactionService;

    const team = yield* tx
      .run(builder.team.where("id", "=", teamId).one())
      .pipe(Effect.andThen(Option.fromNullable));

    const activityUpdate =
      activityId === undefined
        ? {}
        : { latestActivityId: maxActivityId(team.latestActivityId, activityId) };

    yield* tx.mutate.team.update({
      id: teamId,
      postCount: Math.max(0, team.postCount + postDelta),
      eventCount: Math.max(0, team.eventCount + eventDelta),
      ...activityUpdate,
    });
  },
);
