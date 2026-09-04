import type { LiveSchema, Query } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  commentReactions,
  executeConversationsChip,
  hasAccessToTeam,
  inAccessibleTeamBySession,
  myCommentSub,
  myPostSub,
  paginate,
  paginateOptional,
  postReactions,
  type SessionCtx,
  topCommenters,
  WithPagination,
} from "#helpers/index";

export const CircleFeedSort = Schema.Union(Schema.Literal("activity"), Schema.Literal("created"));
export type CircleFeedSort = typeof CircleFeedSort.Type;

const circleFeedOrderBy = (sort: CircleFeedSort) =>
  sort === "activity" ? "activitySortPath" : "sortPath";

const withVisibleEventKinds =
  (ctx: SessionCtx) =>
  <T extends Query<"teamMessageBoardPostEvent", LiveSchema>>(query: T) =>
    query.where(({ or, and, cmp, exists }) =>
      or(
        cmp("kind", "=", "reply"),
        and(
          cmp("kind", "=", "postMentioned"),
          exists("sourcePost", (sourcePost) => inAccessibleTeamBySession(ctx)(sourcePost), {
            flip: false,
          }),
        ),
      ),
    );

export const eventQueries = {
  conversationEventCursors: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String }).pipe(WithPagination()),
    ({ args: { limit, start, dir, postId, teamId }, ctx }) =>
      paginate(
        withVisibleEventKinds(ctx)(
          builder.teamMessageBoardPostEvent.whereExists(
            "rootPost",
            (q) =>
              q
                .where("id", "=", postId)
                .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
            { scalar: true },
          ),
        ),
        { limit, dir, start, orderBy: "sortPath" },
      ),
  ),
  circleFeedCursors: defineQuery(
    Schema.Struct({ teamId: Schema.String, sort: CircleFeedSort }).pipe(
      WithPagination({ optional: true }),
    ),
    ({ args: { teamId, sort, limit, start, dir }, ctx }) =>
      paginateOptional(
        builder.teamMessageBoardEvent.whereExists("team", hasAccessToTeam(ctx, teamId), {
          scalar: true,
        }),
        { limit, dir, start, orderBy: circleFeedOrderBy(sort) },
      ),
  ),
  conversationEvents: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String }).pipe(WithPagination()),
    ({ args: { limit, start, dir, postId, teamId }, ctx }) =>
      paginate(
        withVisibleEventKinds(ctx)(
          builder.teamMessageBoardPostEvent.whereExists(
            "rootPost",
            (q) =>
              q
                .where("id", "=", postId)
                .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
            { scalar: true },
          ),
        )
          .related("reply", (q) =>
            q
              .related("author", (q) => q.related("user"))
              .related("reactions", commentReactions)
              .related("subscribers", myCommentSub(ctx)),
          )
          .related("sourcePost", (q) => q.related("team"))
          .related("sourceComment", (q) => q.related("author", (aq) => aq.related("user")))
          .related("actorMember", (q) => q.related("user")),
        { limit, dir, start, orderBy: "sortPath" },
      ),
  ),
  circleFeed: defineQuery(
    Schema.Struct({
      teamId: Schema.String,
      sort: CircleFeedSort,
      afterActivityId: Schema.optional(Schema.String),
    }).pipe(WithPagination({ optional: true })),
    ({ args: { teamId, sort, afterActivityId, limit, start, dir }, ctx }) =>
      paginateOptional(
        builder.teamMessageBoardEvent
          .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
          .related("post", (q) =>
            q
              .related("reactions", postReactions)
              .related("author", (q) => q.related("user").one())
              .related("subscribers", myPostSub(ctx))
              .related("currentDecision")
              .related("latestDecisionRun")
              .related("topCommenters", topCommenters)
              .related("memberAgentConversations", executeConversationsChip(ctx))
              .related("activity", (q) =>
                (afterActivityId === undefined ? q : q.where("id", ">", afterActivityId))
                  .where("actorMemberId", "!=", ctx.memberId)
                  .orderBy("id", "desc")
                  .limit(1),
              ),
          ),
        { limit, dir, start, orderBy: circleFeedOrderBy(sort) },
      ),
  ),
  circleEventById: defineQuery(
    Schema.Struct({
      teamId: Schema.String,
      id: Schema.String,
      afterActivityId: Schema.optional(Schema.String),
    }),
    ({ args: { teamId, id, afterActivityId }, ctx }) =>
      builder.teamMessageBoardEvent
        .where("id", "=", id)
        .where("teamId", "=", teamId)
        .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
        .related("post", (q) =>
          q
            .related("reactions", postReactions)
            .related("author", (q) => q.related("user").one())
            .related("subscribers", myPostSub(ctx))
            .related("currentDecision")
            .related("latestDecisionRun")
            .related("topCommenters", topCommenters)
            .related("memberAgentConversations", executeConversationsChip(ctx))
            .related("activity", (q) =>
              (afterActivityId === undefined ? q : q.where("id", ">", afterActivityId))
                .where("actorMemberId", "!=", ctx.memberId)
                .orderBy("id", "desc")
                .limit(1),
            ),
        )
        .one(),
  ),
  circleEventByPostId: defineQuery(
    Schema.Struct({
      teamId: Schema.String,
      postId: Schema.String,
      afterActivityId: Schema.optional(Schema.String),
    }),
    ({ args: { teamId, postId, afterActivityId }, ctx }) =>
      builder.teamMessageBoardEvent
        .where("postId", "=", postId)
        .where("teamId", "=", teamId)
        .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
        .related("post", (q) =>
          q
            .related("reactions", postReactions)
            .related("author", (q) => q.related("user").one())
            .related("subscribers", myPostSub(ctx))
            .related("currentDecision")
            .related("latestDecisionRun")
            .related("topCommenters", topCommenters)
            .related("memberAgentConversations", executeConversationsChip(ctx))
            .related("activity", (q) =>
              (afterActivityId === undefined ? q : q.where("id", ">", afterActivityId))
                .where("actorMemberId", "!=", ctx.memberId)
                .orderBy("id", "desc")
                .limit(1),
            ),
        )
        .one(),
  ),
  conversationEventById: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String, id: Schema.String }),
    ({ args: { postId, teamId, id }, ctx }) =>
      withVisibleEventKinds(ctx)(
        builder.teamMessageBoardPostEvent
          .where("id", "=", id)
          .whereExists(
            "rootPost",
            (q) =>
              q
                .where("id", "=", postId)
                .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
            { scalar: true },
          ),
      )
        .related("reply", (q) =>
          q
            .related("author", (q) => q.related("user"))
            .related("reactions", commentReactions)
            .related("subscribers", myCommentSub(ctx)),
        )
        .related("sourcePost", (q) => q.related("team"))
        .related("sourceComment", (q) => q.related("author", (aq) => aq.related("user")))
        .related("actorMember", (q) => q.related("user"))
        .one(),
  ),
  conversationEventByReplyId: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String, replyId: Schema.String }),
    ({ args: { postId, teamId, replyId }, ctx }) =>
      builder.teamMessageBoardPostEvent
        .where("replyId", "=", replyId)
        .whereExists(
          "rootPost",
          (q) =>
            q
              .where("id", "=", postId)
              .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
          { scalar: true },
        )
        .related("reply", (q) =>
          q
            .related("author", (q) => q.related("user"))
            .related("reactions", commentReactions)
            .related("subscribers", myCommentSub(ctx)),
        )
        .related("sourcePost", (q) => q.related("team"))
        .related("sourceComment", (q) => q.related("author", (aq) => aq.related("user")))
        .related("actorMember", (q) => q.related("user"))
        .one(),
  ),
};
