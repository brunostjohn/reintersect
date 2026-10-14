import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { EditorDraftTargetSchema, editorDraftId } from "#helpers/editorDraft";
import { isActiveMemberByUserId } from "#helpers/member";

export const editorDraftQueries = {
  editor: defineQuery(EditorDraftTargetSchema, ({ args: { scope, targetId }, ctx }) =>
    builder.editorDraft
      .where("id", "=", editorDraftId({ memberId: ctx.memberId, scope, targetId }))
      .where("memberId", "=", ctx.memberId)
      .whereExists("member", isActiveMemberByUserId(ctx), { scalar: true })
      .one(),
  ),
};
