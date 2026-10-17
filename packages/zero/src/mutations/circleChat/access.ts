import type { SessionCtx, TeamAccess } from "#helpers/index";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Effect, Option, Order } from "effect";
import { builder } from "#builder";
import { assertCircleWritable, findLockedAccessibleTeamById } from "#mutations/lockedEntities";
import { lockPostRow, lockTeamRow } from "#mutations/locking";

interface LockWritableCircleOptions {
  readonly teamId: string;
  readonly ctx: SessionCtx;
  readonly access: TeamAccess;
}

export const lockWritableCircle = Effect.fn("circleChat.lockWritableCircle.client")(function* ({
  teamId,
  ctx,
  access,
}: LockWritableCircleOptions) {
  const team = yield* findLockedAccessibleTeamById({ teamId, ctx, access });

  yield* assertCircleWritable(team.id);

  return team;
});

export const lockSystemCircle = Effect.fn("circleChat.lockSystemCircle.client")(function* (
  teamId: string,
) {
  const tx = yield* TransactionService;

  yield* lockTeamRow(teamId);

  return yield* tx
    .run(builder.team.where("id", "=", teamId).related("head").one())
    .pipe(Effect.andThen(Option.fromNullable));
});

const findCirclePost = Effect.fn("circleChat.findCirclePost.client")(function* (
  teamId: string,
  postId: string,
) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(builder.teamMessageBoardPost.where("id", "=", postId).where("teamId", "=", teamId).one())
    .pipe(Effect.andThen(Option.fromNullable));
});

export const lockCirclePosts = Effect.fn("circleChat.lockCirclePosts.client")(function* (
  teamId: string,
  postIds: ReadonlyArray<string>,
) {
  const ordered = Array.sort(Array.dedupe(postIds), Order.string);

  yield* Effect.forEach(ordered, (postId) => findCirclePost(teamId, postId), { discard: true });
  yield* Effect.forEach(ordered, lockPostRow, { discard: true });

  return yield* Effect.forEach(ordered, (postId) => findCirclePost(teamId, postId));
});

export const lockCirclePost = Effect.fn("circleChat.lockCirclePost.client")(function* (
  teamId: string,
  postId: string,
) {
  yield* findCirclePost(teamId, postId);
  yield* lockPostRow(postId);

  return yield* findCirclePost(teamId, postId);
});
