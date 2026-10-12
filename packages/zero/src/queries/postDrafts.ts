import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { isActiveMemberByUserId } from "#helpers/member";

export const postDraftQueries = {
  byId: defineQuery(Schema.Struct({ id: Schema.String }), ({ args: { id }, ctx }) =>
    builder.postDraft
      .where("id", "=", id)
      .where("memberId", "=", ctx.memberId)
      .whereExists("member", isActiveMemberByUserId(ctx), { scalar: true })
      .one(),
  ),
  mine: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.postDraft
      .where("memberId", "=", ctx.memberId)
      .whereExists("member", isActiveMemberByUserId(ctx), { scalar: true })
      .orderBy("updatedAt", "desc"),
  ),
};
