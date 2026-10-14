import type { SessionCtx } from "@reintersect/zero/helpers";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { builder } from "@reintersect/zero";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { videoMomentReactionClientMutators } from "@reintersect/zero/mutations";
import { Effect, Match, Option, Schema } from "effect";
import { clampCreatedAt } from "#mutations/server/createdAt";
import {
  captureVideoMomentReactionAdded,
  type VideoMomentTarget,
} from "#mutations/server/reactionAnalytics";
import { requireWorkspaceReactionKey } from "#mutations/server/reactionKey";
import { defineServerEffectMutator } from "#zero/effect/server";
import { requireAccessibleTeam } from "#zero/helpers/access";

const VideoMomentLocation = Schema.Literal("Post", "Comment", "PostDraft");

interface ResolveVideoMomentTargetOptions {
  ctx: SessionCtx;
  fileUploadId: string;
}

const resolveVideoMomentTarget = Effect.fn("videoMomentReaction.resolveTarget")(function* ({
  ctx,
  fileUploadId,
}: ResolveVideoMomentTargetOptions) {
  const tx = yield* TransactionService;

  const upload = yield* tx
    .run(builder.fileUpload.where("id", "=", fileUploadId).where("status", "=", "Uploaded").one())
    .pipe(Effect.andThen(Option.fromNullable));
  const location = yield* Option.fromNullable(upload.uploadLocation).pipe(
    Option.filter(Schema.is(VideoMomentLocation)),
  );
  const locationId = yield* Option.fromNullable(upload.locationId);

  return yield* Match.value(location).pipe(
    Match.when("Post", () =>
      tx.run(builder.teamMessageBoardPost.where("id", "=", locationId).one()).pipe(
        Effect.andThen(Option.fromNullable),
        Effect.tap((post) => requireAccessibleTeam(ctx, post.teamId)),
        Effect.map(
          (post): VideoMomentTarget => ({
            location: "post",
            postId: post.id,
            circleId: post.teamId,
          }),
        ),
      ),
    ),
    Match.when("Comment", () =>
      tx
        .run(builder.teamMessageBoardPostComment.where("id", "=", locationId).related("post").one())
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.andThen((comment) =>
            Option.fromNullable(comment.teamId).pipe(
              Option.orElse(() =>
                Option.map(Option.fromNullable(comment.post), ({ teamId }) => teamId),
              ),
              Option.map((teamId) => ({ teamId, postId: comment.postId })),
            ),
          ),
          Effect.tap(({ teamId }) => requireAccessibleTeam(ctx, teamId)),
          Effect.map(
            ({ teamId, postId }): VideoMomentTarget => ({
              location: "reply",
              postId,
              circleId: teamId,
            }),
          ),
        ),
    ),
    Match.when("PostDraft", () =>
      tx
        .run(
          builder.postDraft.where("id", "=", locationId).where("memberId", "=", ctx.memberId).one(),
        )
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.map(
            (draft): VideoMomentTarget => ({
              location: "draft",
              postId: null,
              circleId: draft.teamId,
            }),
          ),
        ),
    ),
    Match.exhaustive,
  );
});

export const videoMomentReactionServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      fileUploadId: Schema.String,
      emoji: Schema.String,
      timeMs: Schema.Int.pipe(Schema.between(0, 86_400_000)),
      createdAt: Schema.Int,
    }),
    Effect.fn("videoMomentReaction.create.server")(function* ({
      args: { id, fileUploadId, emoji, timeMs, createdAt: rawCreatedAt },
      ctx,
    }) {
      const createdAt = yield* clampCreatedAt(rawCreatedAt);
      const { kind } = yield* requireWorkspaceReactionKey({ emoji, ctx });

      const target = yield* resolveVideoMomentTarget({ ctx, fileUploadId }).pipe(
        Effect.catchTag(
          "NoSuchElementException",
          () => new NotAllowedException({ message: "You are not allowed to react to this video" }),
        ),
      );

      yield* videoMomentReactionClientMutators.create.effect({
        args: { id, fileUploadId, emoji, timeMs, createdAt },
        ctx,
      });

      yield* captureVideoMomentReactionAdded({
        ctx,
        emoji,
        emojiKind: kind,
        fileUploadId,
        target,
        timeMs,
      });
    }),
  ),
};
