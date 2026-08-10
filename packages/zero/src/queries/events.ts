import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  bySlug,
  commentReactions,
  hasAccess,
  isTeamMember,
  myCommentSub,
  myPostSub,
  paginate,
  paginateOptional,
  postReactions,
  topCommenters,
  WithPagination,
} from "#helpers/index";

export const eventQueries = {
  conversationEvents: defineQuery(
    Schema.Struct({ postId: Schema.String }).pipe(WithPagination()),
    ({ args: { limit, start, dir, postId }, ctx }) =>
      paginate(
        builder.teamMessageBoardPostEvent
          .where("rootPostId", "=", postId)
          .whereExists(
            "rootPost",
            (q) => q.where("id", "=", postId).whereExists("team", hasAccess(ctx)),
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
    Schema.Struct({ circleSlug: Schema.String }).pipe(WithPagination({ optional: true })),
    ({ args: { circleSlug, limit, start, dir }, ctx }) =>
      paginateOptional(
        builder.teamMessageBoardEvent
          .whereExists("team", (q) =>
            bySlug(ctx, circleSlug)(q).whereExists("teamMembers", isTeamMember(ctx)),
          )
          .related("post", (q) =>
            q
              .related("reactions", postReactions)
              .related("author", (q) => q.related("user").one())
              .related("subscribers", myPostSub(ctx))
              .related("topCommenters", topCommenters),
          ),
        { limit, dir, start, orderBy: "sortPath" },
      ),
  ),
  circleEventById: defineQuery(
    Schema.Struct({ circleSlug: Schema.String, id: Schema.String }),
    ({ args: { circleSlug, id }, ctx }) =>
      builder.teamMessageBoardEvent
        .where("id", "=", id)
        .whereExists("team", (q) =>
          bySlug(ctx, circleSlug)(q).whereExists("teamMembers", isTeamMember(ctx)),
        )
        .related("post", (q) =>
          q
            .related("reactions", postReactions)
            .related("author", (q) => q.related("user").one())
            .related("subscribers", myPostSub(ctx))
            .related("topCommenters", topCommenters),
        )
        .one(),
  ),
  conversationEventById: defineQuery(
    Schema.Struct({ id: Schema.String }),
    ({ args: { id }, ctx }) =>
      builder.teamMessageBoardPostEvent
        .where("id", "=", id)
        .whereExists("rootPost", (q) => q.whereExists("team", hasAccess(ctx)))
        .related("reply", (q) =>
          q
            .related("author", (q) => q.related("user"))
            .related("reactions", commentReactions)
            .related("subscribers", myCommentSub(ctx)),
        )
        .one(),
  ),
};
