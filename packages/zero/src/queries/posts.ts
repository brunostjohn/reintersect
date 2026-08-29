import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  executeConversationsChip,
  hasAccess,
  inAccessibleTeamBySession,
  isActiveTeamMemberBySession,
  myPostSub,
  postReactions,
  topCommenters,
} from "#helpers/index";

export const postQueries = {
  recent: defineQuery(
    Schema.Struct({
      postIds: Schema.Array(Schema.String).pipe(Schema.minItems(1), Schema.maxItems(20)),
    }),
    ({ args: { postIds }, ctx }) =>
      builder.teamMessageBoardPost
        .whereExists("team", hasAccess(ctx))
        .where("id", "IN", postIds)
        .related("team"),
  ),
  thisPost: defineQuery(
    Schema.Struct({
      postId: Schema.String,
    }),
    ({ args: { postId }, ctx }) =>
      builder.teamMessageBoardPost
        .whereExists("team", hasAccess(ctx), { scalar: true })
        .where("id", "=", postId)
        .related("reactions", postReactions)
        .related("author", (q) => q.related("user").one())
        .related("subscribers", myPostSub(ctx))
        .related("topCommenters", topCommenters)
        .related("team")
        .related("feedEvent", (q) => q.one())
        .related("currentDecision", (q) =>
          q
            .related("resolvedBy", (mq) => mq.related("user").one())
            .related("sourceRun", (rq) => rq.one())
            .related("participants", (pq) =>
              pq.orderBy("rank", "asc").related("member", (mq) => mq.related("user").one()),
            )
            .one(),
        )
        .related("latestDecisionRun", (q) =>
          q.related("requestedByMember", (mq) => mq.related("user").one()).one(),
        )
        .related("memberAgentConversations", executeConversationsChip(ctx))
        .one(),
  ),
  isSubscribed: defineQuery(
    Schema.Struct({
      postId: Schema.String,
    }),
    ({ args: { postId }, ctx }) =>
      builder.teamMessageBoardPostSubscriber
        .where("postId", "=", postId)
        .whereExists("teamMember", (q) => q.where("memberId", "=", ctx.memberId), { scalar: true })
        .related("teamMember", (q) => q.where("memberId", "=", ctx.memberId).one())
        .one(),
  ),
  myUnreadActivity: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.teamMessageBoardPostSubscriber
      .where("hasUnreadActivity", "=", true)
      .whereExists("teamMember", isActiveTeamMemberBySession(ctx))
      .whereExists("post", inAccessibleTeamBySession(ctx))
      .related("teamMember", (q) => q.where("memberId", "=", ctx.memberId).one()),
  ),
};

export type RecentPostsResult = QueryResultType<typeof postQueries.recent>;
export type ThisPostResult = QueryResultType<typeof postQueries.thisPost>;
export type IsSubscribedResult = QueryResultType<typeof postQueries.isSubscribed>;
