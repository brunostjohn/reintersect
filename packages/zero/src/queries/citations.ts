import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { hasAccess } from "#helpers/index";

export const citationQueries = {
  citedPost: defineQuery(Schema.Struct({ postId: Schema.String }), ({ args: { postId }, ctx }) =>
    builder.teamMessageBoardPost
      .where("id", "=", postId)
      .whereExists("team", hasAccess(ctx))
      .related("author", (q) => q.related("user").one())
      .one(),
  ),
  citedReply: defineQuery(Schema.Struct({ replyId: Schema.String }), ({ args: { replyId }, ctx }) =>
    builder.teamMessageBoardPostComment
      .where("id", "=", replyId)
      .whereExists("post", (q) => q.whereExists("team", hasAccess(ctx)))
      .related("author", (q) => q.related("user").one())
      .related("post", (q) => q.one())
      .one(),
  ),
};

export type CitedPostResult = QueryResultType<typeof citationQueries.citedPost>;
export type CitedReplyResult = QueryResultType<typeof citationQueries.citedReply>;
