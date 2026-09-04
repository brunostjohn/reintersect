import type { SessionCtx } from "@reintersect/zero/helpers";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { getContentStatus } from "@reintersect/tiptap/isomorphic";
import { TiptapDraftSchema } from "@reintersect/tiptap/isomorphic/validators";
import { builder } from "@reintersect/zero";
import { AlreadyExistsException } from "@reintersect/zero/effect/errors";
import { postDraftClientMutators } from "@reintersect/zero/mutations";
import { Clock, Effect, Option, Schema } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";
import { requireAccessibleTeamIfSelected, requireActiveMember } from "#zero/helpers/access";
import { associateAddedUploads, deleteAssociatedUploads } from "#zero/helpers/files";

const PostDraftSnapshotArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  title: TiptapDraftSchema,
  content: TiptapDraftSchema,
  teamId: Schema.NullOr(Cuid2Schema),
  updatedAt: Schema.Number,
}).pipe(
  Schema.filter(({ title, content }) =>
    getContentStatus(title).isEmpty && getContentStatus(content).isEmpty
      ? "A draft requires a title or content"
      : true,
  ),
);

const rejectForeignDraftId = Effect.fn("postDraft.rejectForeignDraftId")(function* (
  ctx: SessionCtx,
  id: string,
) {
  const tx = yield* TransactionService;

  const existing = yield* tx
    .run(builder.postDraft.where("id", "=", id).one())
    .pipe(Effect.map(Option.fromNullable));

  yield* Effect.fail(
    new AlreadyExistsException({ entityName: "postDraft", message: "Draft id is not available" }),
  ).pipe(Effect.when(() => Option.isSome(existing) && existing.value.memberId !== ctx.memberId));
});

export const postDraftServerMutators = {
  promote: defineServerEffectMutator(
    PostDraftSnapshotArgsSchema,
    Effect.fn("postDraft.promote.server")(function* ({
      args: { id, title, content, teamId },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;

      const now = yield* Clock.currentTimeMillis;

      yield* requireActiveMember(ctx);
      yield* requireAccessibleTeamIfSelected(ctx, teamId);
      yield* rejectForeignDraftId(ctx, id);

      yield* postDraftClientMutators.promote.effect({
        args: { id, title, content, teamId, updatedAt: now },
        ctx,
      });

      yield* associateAddedUploads({
        memberId: ctx.memberId,
        location: "PostDraft",
        locationId: id,
        content,
      });

      yield* defer(
        analytics
          .sessionFromCtx(ctx, { circleId: teamId ?? undefined })
          .capture("post_draft_saved", { draft_id: id, target_circle_id: teamId ?? undefined }),
      );
    }),
  ),
  save: defineServerEffectMutator(
    PostDraftSnapshotArgsSchema,
    Effect.fn("postDraft.save.server")(function* ({ args: { id, title, content, teamId }, ctx }) {
      const now = yield* Clock.currentTimeMillis;

      yield* requireActiveMember(ctx);
      yield* requireAccessibleTeamIfSelected(ctx, teamId);

      yield* postDraftClientMutators.save.effect({
        args: { id, title, content, teamId, updatedAt: now },
        ctx,
      });

      yield* associateAddedUploads({
        memberId: ctx.memberId,
        location: "PostDraft",
        locationId: id,
        content,
      });
    }),
  ),
  delete: defineServerEffectMutator(
    Schema.Struct({ id: Cuid2Schema }),
    Effect.fn("postDraft.delete.server")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      yield* requireActiveMember(ctx);

      const owned = yield* tx
        .run(builder.postDraft.where("id", "=", id).where("memberId", "=", ctx.memberId).one())
        .pipe(Effect.map(Option.fromNullable));

      yield* postDraftClientMutators.delete.effect({ args: { id }, ctx });

      yield* Option.match(owned, {
        onNone: () => Effect.void,
        onSome: (draft) => deleteAssociatedUploads("PostDraft", draft.id),
      });

      const discardedCircleId = owned.pipe(
        Option.flatMapNullable((draft) => draft.teamId),
        Option.getOrUndefined,
      );

      yield* defer(
        analytics
          .sessionFromCtx(ctx, { circleId: discardedCircleId })
          .capture("post_draft_discarded", { draft_id: id, target_circle_id: discardedCircleId }),
      );
    }),
  ),
};
