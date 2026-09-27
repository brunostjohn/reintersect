import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, videoMomentBucketMs } from "@reintersect/effect/schema";
import { Effect, Number, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { AlreadyExistsException, NotAllowedException } from "#effect/errors";

export const CreateVideoMomentReactionArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  fileUploadId: Schema.String,
  emoji: Schema.String,
  timeMs: Schema.Int.pipe(Schema.between(0, 86_400_000)),
  createdAt: Schema.Int,
});

export const DeleteVideoMomentReactionArgsSchema = Schema.Struct({
  id: Cuid2Schema,
});

export const videoMomentReactionClientMutators = {
  create: defineEffectMutator(
    CreateVideoMomentReactionArgsSchema,
    Effect.fn("videoMomentReaction.create.client")(function* ({
      args: { id, fileUploadId, emoji, timeMs, createdAt },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const bucketed = videoMomentBucketMs(timeMs);

      const asset = yield* tx
        .run(
          builder.videoAsset
            .where("fileUploadId", "=", fileUploadId)
            .where("orgId", "=", ctx.orgId)
            .one(),
        )
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.catchTag(
            "NoSuchElementException",
            () =>
              new NotAllowedException({
                message: "You are not allowed to react to this video",
              }),
          ),
        );

      const momentMs = Option.fromNullable(asset.durationMs).pipe(
        Option.match({
          onNone: () => bucketed,
          onSome: (durationMs) =>
            Number.clamp(bucketed, { minimum: 0, maximum: videoMomentBucketMs(durationMs) }),
        }),
      );

      const existing = yield* tx
        .run(
          builder.videoMomentReaction
            .where("fileUploadId", "=", fileUploadId)
            .where("memberId", "=", ctx.memberId)
            .where("emoji", "=", emoji)
            .where("timeMs", "=", momentMs)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      if (existing.pipe(Option.isSome))
        return yield* new AlreadyExistsException({
          message: "Reaction already exists",
          entityName: "videoMomentReaction",
        });

      yield* tx.mutate.videoMomentReaction.insert({
        id,
        fileUploadId,
        orgId: ctx.orgId,
        memberId: ctx.memberId,
        emoji,
        timeMs: momentMs,
        createdAt,
      });
    }),
  ),
  delete: defineEffectMutator(
    DeleteVideoMomentReactionArgsSchema,
    Effect.fn("videoMomentReaction.delete.client")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;

      const reaction = yield* tx
        .run(
          builder.videoMomentReaction
            .where("id", "=", id)
            .where("memberId", "=", ctx.memberId)
            .one(),
        )
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.catchTag(
            "NoSuchElementException",
            () =>
              new NotAllowedException({
                message: "You are not allowed to delete this reaction",
              }),
          ),
        );

      yield* tx.mutate.videoMomentReaction.delete({ id: reaction.id });
    }),
  ),
};
