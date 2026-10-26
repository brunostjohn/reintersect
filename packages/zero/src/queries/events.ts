import type { LiveSchema, Query } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  accessibleAgentConversation,
  circleHostedBlocks,
  commentReactions,
  executeConversationsChip,
  type HostedBlocksScope,
  hasAccessToTeam,
  inAccessibleTeamBySession,
  isTeamMemberFull,
  myCommentSubByTeamId,
  myPostSubByTeamId,
  paginate,
  paginateOptional,
  postReactions,
  type SessionCtx,
  topCommenters,
  visibleComment,
  WithPagination,
  withActorIdentity,
  withConversationState,
  withPostCounts,
} from "#helpers/index";

export const CircleFeedSort = Schema.Union(Schema.Literal("activity"), Schema.Literal("created"));
export type CircleFeedSort = typeof CircleFeedSort.Type;

const circleFeedOrderBy = (sort: CircleFeedSort) =>
  sort === "activity" ? "activitySortPath" : "sortPath";

const withVisibleEventKinds =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    query: Query<"teamMessageBoardPostEvent", LiveSchema, TReturn, TPinned>,
  ) =>
    query.where(({ or, and, cmp, exists }) =>
      or(
        cmp("kind", "=", "reply"),
        cmp("kind", "=", "postResolved"),
        cmp("kind", "=", "postDecisionUpdated"),
        cmp("kind", "=", "callStarted"),
        cmp("kind", "=", "callEnded"),
        cmp("kind", "=", "callMoved"),
        cmp("kind", "=", "agentExecutionStarted"),
        and(
          cmp("kind", "=", "postMentioned"),
          exists("sourcePost", (sourcePost) => inAccessibleTeamBySession(ctx)(sourcePost), {
            flip: false,
          }),
        ),
      ),
    );

const withThreadReply =
  (scope: HostedBlocksScope) =>
  <TReturn, TPinned extends string = never>(
    query: Query<"teamMessageBoardPostComment", LiveSchema, TReturn, TPinned>,
  ) =>
    visibleComment(scope.ctx)(query)
      .related("author", withActorIdentity)
      .related("reactions", commentReactions)
      .related("subscribers", myCommentSubByTeamId(scope.ctx, scope.teamId))
      .related("connectReplica")
      .related("integrationBlocks", circleHostedBlocks(scope));

interface AccessiblePostOptions {
  ctx: SessionCtx;
  postId: string;
  teamId: string;
}

const accessibleTeamMember =
  (ctx: SessionCtx, teamId: string) =>
  <TReturn, TPinned extends string = never>(
    query: Query<"teamMember", LiveSchema, TReturn, TPinned>,
  ) =>
    isTeamMemberFull(ctx)(query.where("teamId", "=", teamId));

const accessiblePostById =
  ({ ctx, postId, teamId }: AccessiblePostOptions) =>
  <TReturn, TPinned extends string = never>(
    query: Query<"teamMessageBoardPost", LiveSchema, TReturn, TPinned>,
  ) =>
    query
      .where("id", "=", postId)
      .whereExists(
        "team",
        (team) =>
          team
            .where("id", "=", teamId)
            .whereExists("teamMembers", accessibleTeamMember(ctx, teamId), { scalar: true }),
        { scalar: true },
      );

const accessibleConversationEvents = ({ ctx, postId, teamId }: AccessiblePostOptions) =>
  withVisibleEventKinds(ctx)(
    builder.teamMessageBoardPostEvent
      .where("rootPostId", "=", postId)
      .whereExists("rootPost", (q) =>
        q
          .where("id", "=", postId)
          .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
      ),
  );

export const eventQueries = {
  replyReferences: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String }),
    ({ args: { postId, teamId }, ctx }) =>
      builder.teamMessageBoardPostEvent
        .where("rootPostId", "=", postId)
        .where("kind", "=", "reply")
        .whereExists(
          "reply",
          (reply) => visibleComment(ctx)(reply).where("authorId", "!=", ctx.memberId),
          { flip: false },
        )
        .whereExists("rootPost", accessiblePostById({ ctx, postId, teamId }))
        .related("parent")
        .orderBy("sortPath", "asc"),
  ),
  parentReplyNeighbor: defineQuery(
    Schema.Struct({
      postId: Schema.String,
      teamId: Schema.String,
      sortPath: Schema.String,
      direction: Schema.Literal("previous", "next"),
    }),
    ({ args: { postId, teamId, sortPath, direction }, ctx }) => {
      const rootReplies = builder.teamMessageBoardPostEvent
        .where("rootPostId", "=", postId)
        .where("kind", "=", "reply")
        .where("parentId", "IS", null)
        .whereExists("reply", visibleComment(ctx))
        .whereExists("rootPost", accessiblePostById({ ctx, postId, teamId }));
      const operator = direction === "previous" ? "<" : ">";
      const order = direction === "previous" ? "desc" : "asc";

      return rootReplies.where("sortPath", operator, sortPath).orderBy("sortPath", order).one();
    },
  ),
  postReadWatermark: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String }),
    ({ args: { postId, teamId }, ctx }) =>
      builder.teamMessageBoardPostSubscriber
        .where("postId", "=", postId)
        .whereExists("post", accessiblePostById({ ctx, postId, teamId }))
        .whereExists("teamMember", accessibleTeamMember(ctx, teamId), { scalar: true })
        .one(),
  ),
  threadReadWatermarks: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String }),
    ({ args: { postId, teamId }, ctx }) =>
      builder.teamMessageBoardPostCommentThreadSubscriber
        .whereExists("comment", (comment) =>
          visibleComment(ctx)(comment)
            .where("postId", "=", postId)
            .whereExists("post", accessiblePostById({ ctx, postId, teamId })),
        )
        .whereExists("teamMember", accessibleTeamMember(ctx, teamId), { scalar: true }),
  ),
  conversationEventCursors: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String }).pipe(WithPagination()),
    ({ args: { limit, start, dir, postId, teamId }, ctx }) =>
      paginate(accessibleConversationEvents({ ctx, postId, teamId }), {
        limit,
        dir,
        start,
        orderBy: "sortPath",
      }),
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
    Schema.Struct({
      postId: Schema.String,
      teamId: Schema.String,
      inclusive: Schema.optional(Schema.Boolean),
    }).pipe(WithPagination()),
    ({ args: { limit, start, dir, postId, teamId, inclusive }, ctx }) =>
      paginate(
        accessibleConversationEvents({ ctx, postId, teamId })
          .related("reply", withThreadReply({ ctx, teamId }))
          .related("sourcePost", (q) => q.related("team"))
          .related("sourceComment", (q) =>
            visibleComment(ctx)(q).related("author", withActorIdentity),
          )
          .related("agentConversation", (conversation) =>
            withConversationState(accessibleAgentConversation(ctx)(conversation)),
          )
          .related("actorMember", (q) => q.related("user"))
          .related("call", (q) =>
            q.related("createdBy", (mq) => mq.related("user").one()).related("participants"),
          )
          .related("callMirror")
          .related("actor", withActorIdentity),
        { limit, dir, start, inclusive, orderBy: "sortPath" },
      ),
  ),
  threadReplyTail: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String, rootReplyId: Schema.String }),
    ({ args: { postId, teamId, rootReplyId }, ctx }) =>
      accessibleConversationEvents({ ctx, postId, teamId })
        .where("kind", "=", "reply")
        .where(({ or, cmp, exists }) =>
          or(
            cmp("replyId", "=", rootReplyId),
            exists(
              "parent",
              (parent) =>
                parent
                  .where("rootPostId", "=", postId)
                  .where("replyId", "=", rootReplyId)
                  .whereExists("reply", (reply) =>
                    visibleComment(ctx)(reply).where("postId", "=", postId),
                  ),
              { scalar: true },
            ),
          ),
        )
        .whereExists("reply", (reply) => visibleComment(ctx)(reply).where("postId", "=", postId))
        .orderBy("sortPath", "desc")
        .limit(1)
        .one(),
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
          .related("post", (post) =>
            withPostCounts(post)
              .related("reactions", postReactions)
              .related("author", withActorIdentity)
              .related("subscribers", myPostSubByTeamId(ctx, teamId))
              .related("currentDecision")
              .related("latestDecisionRun")
              .related("topCommenters", topCommenters)
              .related("memberAgentConversations", executeConversationsChip(ctx))
              .related("connectReplica")
              .related("activity", (q) =>
                (afterActivityId === undefined ? q : q.where("id", ">", afterActivityId))
                  .where("actorId", "!=", ctx.memberId)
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
        .related("post", (post) =>
          withPostCounts(post)
            .related("reactions", postReactions)
            .related("author", withActorIdentity)
            .related("subscribers", myPostSubByTeamId(ctx, teamId))
            .related("currentDecision")
            .related("latestDecisionRun")
            .related("topCommenters", topCommenters)
            .related("memberAgentConversations", executeConversationsChip(ctx))
            .related("connectReplica")
            .related("activity", (q) =>
              (afterActivityId === undefined ? q : q.where("id", ">", afterActivityId))
                .where("actorId", "!=", ctx.memberId)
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
        .related("post", (post) =>
          withPostCounts(post)
            .related("reactions", postReactions)
            .related("author", withActorIdentity)
            .related("subscribers", myPostSubByTeamId(ctx, teamId))
            .related("currentDecision")
            .related("latestDecisionRun")
            .related("topCommenters", topCommenters)
            .related("memberAgentConversations", executeConversationsChip(ctx))
            .related("connectReplica")
            .related("activity", (q) =>
              (afterActivityId === undefined ? q : q.where("id", ">", afterActivityId))
                .where("actorId", "!=", ctx.memberId)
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
          .whereExists("rootPost", (q) =>
            q
              .where("id", "=", postId)
              .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
          ),
      )
        .related("reply", withThreadReply({ ctx, teamId }))
        .related("sourcePost", (q) => q.related("team"))
        .related("sourceComment", (q) =>
          visibleComment(ctx)(q).related("author", withActorIdentity),
        )
        .related("agentConversation", (conversation) =>
          withConversationState(accessibleAgentConversation(ctx)(conversation)),
        )
        .related("actorMember", (q) => q.related("user"))
        .one(),
  ),
  conversationEventByReplyId: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String, replyId: Schema.String }),
    ({ args: { postId, teamId, replyId }, ctx }) =>
      builder.teamMessageBoardPostEvent
        .where("replyId", "=", replyId)
        .whereExists("rootPost", (q) =>
          q
            .where("id", "=", postId)
            .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
        )
        .related("reply", withThreadReply({ ctx, teamId }))
        .related("sourcePost", (q) => q.related("team"))
        .related("sourceComment", (q) =>
          visibleComment(ctx)(q).related("author", withActorIdentity),
        )
        .related("agentConversation", (conversation) =>
          withConversationState(accessibleAgentConversation(ctx)(conversation)),
        )
        .related("actorMember", (q) => q.related("user"))
        .one(),
  ),
  conversationEventByRowKey: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String, rowKey: Schema.String }),
    ({ args: { postId, teamId, rowKey }, ctx }) =>
      withVisibleEventKinds(ctx)(
        builder.teamMessageBoardPostEvent
          .where(({ or, cmp }) => or(cmp("id", "=", rowKey), cmp("replyId", "=", rowKey)))
          .whereExists("rootPost", (q) =>
            q
              .where("id", "=", postId)
              .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
          ),
      )
        .related("reply", withThreadReply({ ctx, teamId }))
        .related("sourcePost", (q) => q.related("team"))
        .related("sourceComment", (q) =>
          visibleComment(ctx)(q).related("author", withActorIdentity),
        )
        .related("agentConversation", (conversation) =>
          withConversationState(accessibleAgentConversation(ctx)(conversation)),
        )
        .related("actorMember", (q) => q.related("user"))
        .related("call", (q) =>
          q.related("createdBy", (mq) => mq.related("user").one()).related("participants"),
        )
        .related("callMirror")
        .related("actor", withActorIdentity)
        .one(),
  ),
};
