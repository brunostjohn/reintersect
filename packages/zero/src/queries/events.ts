import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  commentReactions,
  hasAccessToTeam,
  myCommentSub,
  myPostSub,
  paginate,
  paginateOptional,
  postReactions,
  topCommenters,
  WithPagination,
} from "#helpers/index";

export const eventQueries = {
  conversationEventCursors: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String }).pipe(WithPagination()),
    ({ args: { limit, start, dir, postId, teamId }, ctx }) =>
      paginate(
        builder.teamMessageBoardPostEvent.whereExists(
          "rootPost",
          (q) =>
            q
              .where("id", "=", postId)
              .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
          { scalar: true },
        ),
        { limit, dir, start, orderBy: "sortPath" },
      ),
  ),
  circleFeedCursors: defineQuery(
    Schema.Struct({ teamId: Schema.String }).pipe(WithPagination({ optional: true })),
    ({ args: { teamId, limit, start, dir }, ctx }) =>
      paginateOptional(
        builder.teamMessageBoardEvent.whereExists("team", hasAccessToTeam(ctx, teamId), {
          scalar: true,
        }),
        { limit, dir, start, orderBy: "sortPath" },
      ),
  ),
  conversationEvents: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String }).pipe(WithPagination()),
    ({ args: { limit, start, dir, postId, teamId }, ctx }) =>
      paginate(
        builder.teamMessageBoardPostEvent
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
          ),
        { limit, dir, start, orderBy: "sortPath" },
      ),
  ),
  circleFeed: defineQuery(
    Schema.Struct({ teamId: Schema.String }).pipe(WithPagination({ optional: true })),
    ({ args: { teamId, limit, start, dir }, ctx }) =>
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
              .related("topCommenters", topCommenters),
          ),
        { limit, dir, start, orderBy: "sortPath" },
      ),
  ),
  circleEventById: defineQuery(
    Schema.Struct({ teamId: Schema.String, id: Schema.String }),
    ({ args: { teamId, id }, ctx }) =>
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
            .related("topCommenters", topCommenters),
        )
        .one(),
  ),
  circleEventByPostId: defineQuery(
    Schema.Struct({ teamId: Schema.String, postId: Schema.String }),
    ({ args: { teamId, postId }, ctx }) =>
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
            .related("topCommenters", topCommenters),
        )
        .one(),
  ),
  conversationEventById: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String, id: Schema.String }),
    ({ args: { postId, teamId, id }, ctx }) =>
      builder.teamMessageBoardPostEvent
        .where("id", "=", id)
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
        .one(),
  ),
};
