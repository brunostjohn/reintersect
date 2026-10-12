import type { LiveSchema, Query } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { inAccessibleTeamBySession } from "#helpers/index";

const withPollDetails = <TReturn, TPinned extends string = never>(
  q: Query<"poll", LiveSchema, TReturn, TPinned>,
) =>
  q
    .related("options", (option) => option.orderBy("position", "asc"))
    .related("votes", (vote) => vote.related("member", (member) => member.related("user")))
    .related("author", (author) => author.related("user"));

export const pollQueries = {
  byId: defineQuery(Schema.Struct({ pollId: Schema.String }), ({ args: { pollId }, ctx }) =>
    withPollDetails(
      builder.poll.whereExists("post", inAccessibleTeamBySession(ctx)).where("id", "=", pollId),
    ).one(),
  ),
  byDocument: defineQuery(
    Schema.Struct({ postId: Schema.String, commentId: Schema.optional(Schema.String) }),
    ({ args: { postId, commentId }, ctx }) =>
      withPollDetails(
        builder.poll
          .whereExists(
            "post",
            (post) => inAccessibleTeamBySession(ctx)(post.where("id", "=", postId)),
            { scalar: true },
          )
          .where("postId", "=", postId)
          .where("commentId", commentId === undefined ? "IS" : "=", commentId ?? null),
      ),
  ),
};
