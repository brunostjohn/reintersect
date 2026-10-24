import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { withDecisionContent } from "#helpers/decision";
import {
  executeConversationsChip,
  hasAccess,
  inAccessibleTeam,
  inAccessibleTeamBySession,
  inMyGeneralCircle,
  isActiveTeamMemberBySession,
  isTeamMember,
  myPostSub,
  postReactions,
  topCommenters,
  visibleConnectorResource,
  withActorIdentity,
} from "#helpers/index";
import { ilikeContains, SearchLimitSchema, SearchTermSchema } from "#helpers/search";

export const MY_ACTION_OWNER_DECISIONS_LIMIT = 20;

const AUTHORED_BY_ME_POSTS_DEFAULT_LIMIT = 2;

const SEARCH_TITLES_DEFAULT_LIMIT = 8;

const POST_LINKS_LIMIT = 20;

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
  reference: defineQuery(Schema.Struct({ postId: Schema.String }), ({ args: { postId }, ctx }) =>
    builder.teamMessageBoardPost
      .where("id", "=", postId)
      .whereExists("team", hasAccess(ctx))
      .related("author", withActorIdentity)
      .related("team")
      .related("currentDecision")
      .related("counts")
      .one(),
  ),
  thisPost: defineQuery(
    Schema.Struct({
      postId: Schema.String,
    }),
    ({ args: { postId }, ctx }) =>
      builder.teamMessageBoardPost
        .whereExists("team", hasAccess(ctx))
        .where("id", "=", postId)
        .related("reactions", postReactions)
        .related("author", withActorIdentity)
        .related("subscribers", myPostSub(ctx))
        .related("topCommenters", topCommenters)
        .related("team")
        .related("feedEvent", (q) => q.one())
        .related("currentDecision", (decision) => withDecisionContent(decision).one())
        .related("latestDecisionRun", (q) =>
          q.related("requestedByMember", (mq) => mq.related("user").one()).one(),
        )
        .related("memberAgentConversations", executeConversationsChip(ctx))
        .related("resources", (q) =>
          q
            .where("dismissedAt", "IS", null)
            .whereExists("resource", visibleConnectorResource(ctx))
            .related("resource")
            .orderBy("createdAt", "asc"),
        )
        .related("mentions", (q) =>
          q
            .where("dismissedAt", "IS", null)
            .whereExists("toPost", inAccessibleTeam(ctx))
            .related("toPost", (post) => post.related("team"))
            .orderBy("createdAt", "desc")
            .limit(POST_LINKS_LIMIT),
        )
        .related("mentionedIn", (q) =>
          q
            .where("dismissedAt", "IS", null)
            .whereExists("fromPost", inAccessibleTeam(ctx))
            .related("fromPost", (post) => post.related("team"))
            .orderBy("createdAt", "desc")
            .limit(POST_LINKS_LIMIT),
        )
        .related("calls", (q) => q.where("status", "IN", ["scheduled", "live"]))
        .related("appStream", (stream) =>
          stream
            .related("subscriptions", (subscription) =>
              subscription.whereExists("teamMember", isTeamMember(ctx)).one(),
            )
            .one(),
        )
        .related("connectReplica")
        .related("publicLinks")
        .related("counts")
        .one(),
  ),
  replyHint: defineQuery(
    Schema.Struct({ postId: Schema.String, replyId: Schema.String }),
    ({ args: { postId, replyId }, ctx }) =>
      builder.postReplyHint
        .where("replyId", "=", replyId)
        .where("postId", "=", postId)
        .where("status", "=", "answered")
        .whereExists("post", (post) =>
          post.where("id", "=", postId).whereExists("team", hasAccess(ctx)),
        )
        .one(),
  ),
  isSubscribed: defineQuery(
    Schema.Struct({
      postId: Schema.String,
    }),
    ({ args: { postId }, ctx }) =>
      builder.teamMessageBoardPostSubscriber
        .where("postId", "=", postId)
        .whereExists("teamMember", (q) => q.where("memberId", "=", ctx.memberId))
        .related("teamMember", (q) => q.where("memberId", "=", ctx.memberId).one())
        .one(),
  ),
  myUnreadActivity: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.teamMessageBoardPostSubscriber
      .where("hasUnreadActivity", "=", true)
      .where("notificationPreference", "!=", "muted")
      .whereExists("teamMember", isActiveTeamMemberBySession(ctx))
      .whereExists("post", inAccessibleTeamBySession(ctx), { flip: false })
      .related("teamMember", (q) => q.where("memberId", "=", ctx.memberId).one()),
  ),
  myActionOwnerDecisions: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.teamMessageBoardPostDecisionParticipant
      .where("memberId", "=", ctx.memberId)
      .where("role", "=", "action_owner")
      .whereExists("decision", (decision) =>
        decision.whereExists("currentForPost", (post) => post.whereExists("team", hasAccess(ctx))),
      )
      .related("decision", (decision) =>
        decision.related("currentForPost", (post) => post.related("team").one()).one(),
      )
      .limit(MY_ACTION_OWNER_DECISIONS_LIMIT),
  ),
  authoredByMe: defineQuery(
    Schema.Struct({ limit: Schema.optional(Schema.Number) }),
    ({ args: { limit }, ctx }) =>
      builder.teamMessageBoardPost
        .where("authorId", "=", ctx.memberId)
        .where("seeded", "=", false)
        .whereExists("team", hasAccess(ctx), { flip: false })
        .orderBy("createdAt", "desc")
        .limit(limit ?? AUTHORED_BY_ME_POSTS_DEFAULT_LIMIT),
  ),
  authoredInGeneralByMe: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.teamMessageBoardPost
      .where("authorId", "=", ctx.memberId)
      .where("seeded", "=", false)
      .whereExists("team", inMyGeneralCircle(ctx))
      .orderBy("createdAt", "desc")
      .one(),
  ),
  searchTitles: defineQuery(
    Schema.Struct({ search: SearchTermSchema, limit: Schema.optional(SearchLimitSchema) }),
    ({ args: { search, limit }, ctx }) =>
      builder.teamMessageBoardPost
        .whereExists("team", hasAccess(ctx))
        .where("aiGeneratedTitle", "ILIKE", ilikeContains(search))
        .related("team")
        .related("author", withActorIdentity)
        .orderBy("createdAt", "desc")
        .limit(limit ?? SEARCH_TITLES_DEFAULT_LIMIT),
  ),
};

export type RecentPostsResult = QueryResultType<typeof postQueries.recent>;
export type ThisPostResult = QueryResultType<typeof postQueries.thisPost>;
export type IsSubscribedResult = QueryResultType<typeof postQueries.isSubscribed>;
export type MyActionOwnerDecisionsResult = QueryResultType<
  typeof postQueries.myActionOwnerDecisions
>;
export type AuthoredByMePostsResult = QueryResultType<typeof postQueries.authoredByMe>;
