import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { inAccessibleTeamBySession, type SessionCtx } from "#helpers/index";

const accessiblePolls = (ctx: SessionCtx) =>
  builder.poll
    .whereExists("post", inAccessibleTeamBySession(ctx))
    .related("options", (q) => q.orderBy("position", "asc"))
    .related("votes", (q) => q.related("member", (member) => member.related("user")))
    .related("author", (q) => q.related("user"));

export const pollQueries = {
  byId: defineQuery(Schema.Struct({ pollId: Schema.String }), ({ args: { pollId }, ctx }) =>
    accessiblePolls(ctx).where("id", "=", pollId).one(),
  ),
  byDocument: defineQuery(
    Schema.Struct({ postId: Schema.String, commentId: Schema.optional(Schema.String) }),
    ({ args: { postId, commentId }, ctx }) =>
      accessiblePolls(ctx)
        .where("postId", "=", postId)
        .where("commentId", commentId === undefined ? "IS" : "=", commentId ?? null),
  ),
};
