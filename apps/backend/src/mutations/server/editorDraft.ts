import type { EditorDraftTarget, SessionCtx } from "@reintersect/zero/helpers";
import { TransactionService } from "@reintersect/effect/clientServices";
import { getContentStatus } from "@reintersect/tiptap/isomorphic";
import { TiptapDraftSchema } from "@reintersect/tiptap/isomorphic/validators";
import { builder } from "@reintersect/zero";
import {
  EDITOR_DRAFT_TTL,
  EditorDraftScopeSchema,
  EditorDraftTargetSchema,
  fitsEditorDraftLimit,
  hasName,
  inAccessibleTeamBySession,
  writableAgentConversationById,
} from "@reintersect/zero/helpers";
import { editorDraftClientMutators } from "@reintersect/zero/mutations";
import { Clock, Duration, Effect, Match, Option, Schema } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";
import { requireAccessibleTeam, requireActiveMember } from "#zero/helpers/access";

const SaveEditorDraftServerArgsSchema = Schema.Struct({
  scope: EditorDraftScopeSchema,
  targetId: EditorDraftTargetSchema.fields.targetId,
  teamId: Schema.optional(Schema.NullOr(Schema.String)),
  content: TiptapDraftSchema.pipe(
    Schema.filter((content) => fitsEditorDraftLimit(content) || "The draft is too long to sync"),
    Schema.filter((content) => !getContentStatus(content).isEmpty || "A draft requires content"),
  ),
  targetReplyId: Schema.optional(Schema.NullOr(Schema.String)),
  internal: Schema.optional(Schema.Boolean),
});

const resolveDraftTeam = Effect.fn("editorDraft.resolveDraftTeam")(function* (
  ctx: SessionCtx,
  { scope, targetId }: EditorDraftTarget,
) {
  const tx = yield* TransactionService;

  return yield* Match.value(scope).pipe(
    Match.when("circleChat", () => requireAccessibleTeam(ctx, targetId).pipe(Effect.as(targetId))),
    Match.whenOr("reply", "circleChatPane", () =>
      tx
        .run(
          inAccessibleTeamBySession(ctx)(
            builder.teamMessageBoardPost.where("id", "=", targetId),
          ).one(),
        )
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.map((post) => post.teamId),
        ),
    ),
    Match.when("message", () =>
      tx
        .run(
          builder.member
            .where("id", "=", targetId)
            .where("organizationId", "=", ctx.orgId)
            .where("deactivated", "=", false)
            .whereExists("user", hasName)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable), Effect.as(null)),
    ),
    Match.when("agentPrompt", () =>
      tx
        .run(writableAgentConversationById(ctx, targetId)(builder.memberAgentConversation).one())
        .pipe(Effect.andThen(Option.fromNullable), Effect.as(null)),
    ),
    Match.exhaustive,
  );
});

const pruneStaleDrafts = Effect.fn("editorDraft.pruneStaleDrafts")(function* (memberId: string) {
  const tx = yield* TransactionService;

  const now = yield* Clock.currentTimeMillis;
  const stale = yield* tx.run(
    builder.editorDraft
      .where("memberId", "=", memberId)
      .where("updatedAt", "<", now - Duration.toMillis(EDITOR_DRAFT_TTL)),
  );

  yield* Effect.forEach(stale, ({ id }) => tx.mutate.editorDraft.delete({ id }), {
    discard: true,
  });
});

export const editorDraftServerMutators = {
  save: defineServerEffectMutator(
    SaveEditorDraftServerArgsSchema,
    Effect.fn("editorDraft.save.server")(function* ({
      args: { scope, targetId, ...restArgs },
      ctx,
    }) {
      yield* requireActiveMember(ctx);

      const draftTeam = yield* Effect.optionFromOptional(
        resolveDraftTeam(ctx, { scope, targetId }),
      );

      if (Option.isNone(draftTeam)) return;

      yield* pruneStaleDrafts(ctx.memberId);

      yield* editorDraftClientMutators.save.effect({
        args: { ...restArgs, scope, targetId, teamId: draftTeam.value },
        ctx,
      });
    }),
  ),
};
