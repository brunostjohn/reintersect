import { TransactionService } from "@reintersect/effect/clientServices";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import {
  EditorDraftScopeSchema,
  EditorDraftTargetSchema,
  editorDraftId,
  fitsEditorDraftLimit,
} from "#helpers/editorDraft";

const SaveEditorDraftArgsSchema = Schema.Struct({
  scope: EditorDraftScopeSchema,
  targetId: EditorDraftTargetSchema.fields.targetId,
  teamId: Schema.optional(Schema.NullOr(Schema.String)),
  content: Schema.Any.pipe(
    Schema.filter((content) => fitsEditorDraftLimit(content) || "The draft is too long to sync"),
  ),
  targetReplyId: Schema.optional(Schema.NullOr(Schema.String)),
  internal: Schema.optional(Schema.Boolean),
});

export const editorDraftClientMutators = {
  save: defineEffectMutator(
    SaveEditorDraftArgsSchema,
    Effect.fn("editorDraft.save.client")(function* ({
      args: { scope, targetId, teamId, content, targetReplyId, internal },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      const updatedAt = yield* Clock.currentTimeMillis;

      yield* tx.mutate.editorDraft.upsert({
        id: editorDraftId({ memberId, scope, targetId }),
        memberId,
        scope,
        targetId,
        teamId: teamId ?? null,
        content,
        targetReplyId: targetReplyId ?? null,
        internal: internal ?? null,
        updatedAt,
      });
    }),
  ),
  clear: defineEffectMutator(
    EditorDraftTargetSchema,
    Effect.fn("editorDraft.clear.client")(function* ({
      args: { scope, targetId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      const id = editorDraftId({ memberId, scope, targetId });
      const draft = yield* tx
        .run(builder.editorDraft.where("id", "=", id).where("memberId", "=", memberId).one())
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(draft, {
        onNone: () => Effect.void,
        onSome: (existing) => tx.mutate.editorDraft.delete({ id: existing.id }),
      });
    }),
  ),
};
