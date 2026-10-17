import type { LiveSchema, Query } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  circleHostedBlockMirrors,
  circleHostedBlocks,
  directHostedBlocks,
  executeConversationsChip,
  type HostedBlocksScope,
  hasAccess,
  hasAccessToTeam,
  myPostSubByTeamId,
  paginateOptional,
  postReactions,
  topCommenters,
  WithPagination,
  withActorIdentity,
  withPostCounts,
} from "#helpers/index";

const withPostBodyBlocks =
  (scope: HostedBlocksScope) =>
  <TReturn, TPinned extends string = never>(
    post: Query<"teamMessageBoardPost", LiveSchema, TReturn, TPinned>,
  ) =>
    post
      .related("integrationBlocks", (block) =>
        circleHostedBlocks(scope)(block.where("commentId", "IS", null)),
      )
      .related("integrationBlockMirrors", (mirror) =>
        circleHostedBlockMirrors(scope)(mirror.where("commentId", "IS", null)),
      );

export const hostedBlockQueries = {
  circleFeed: defineQuery(
    Schema.Struct({ teamId: Schema.String }).pipe(WithPagination({ optional: true })),
    ({ args: { teamId, limit, start, dir }, ctx }) =>
      paginateOptional(
        builder.teamMessageBoardEvent
          .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
          .related("post", (post) =>
            withPostBodyBlocks({ ctx, teamId })(
              withPostCounts(post)
                .related("reactions", postReactions)
                .related("author", withActorIdentity)
                .related("subscribers", myPostSubByTeamId(ctx, teamId))
                .related("currentDecision")
                .related("latestDecisionRun")
                .related("topCommenters", topCommenters)
                .related("memberAgentConversations", executeConversationsChip(ctx))
                .related("connectReplica")
                .related("activity", (activity) =>
                  activity.where("actorId", "!=", ctx.memberId).orderBy("id", "desc").limit(1),
                ),
            ),
          ),
        { limit, dir, start, orderBy: "activitySortPath" },
      ),
  ),
  thread: defineQuery(Schema.Struct({ postId: Schema.String }), ({ args: { postId }, ctx }) =>
    builder.teamMessageBoardPost
      .whereExists("team", hasAccess(ctx))
      .where("id", "=", postId)
      .related("integrationBlocks", (block) =>
        directHostedBlocks(ctx)(block.where("commentId", "IS", null)),
      )
      .related("integrationBlockMirrors", (mirror) =>
        mirror.where("organizationId", "=", ctx.orgId),
      )
      .one(),
  ),
};
