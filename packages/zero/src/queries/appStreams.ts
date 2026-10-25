import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  appActivityAfter,
  commentReactions,
  hasAccess,
  hasAccessToTeam,
  isTeamMember,
  myPostSubByTeamId,
  mySubscription,
  type PaginationArgs,
  paginate,
  postReactions,
  type SessionCtx,
  visibleComment,
  WithPagination,
  withActorIdentity,
  withAppStreamActivity,
} from "#helpers/index";
import { ilikeContains, SearchTermSchema } from "#helpers/search";

const UNSEEN_APP_CONVERSATIONS_MAX_LIMIT = 500;
export const EXCLUDED_APP_STREAMS_MAX = 50;
export const APP_STREAM_LOG_PAGE_SIZE = 50;
export const APP_STREAM_LOG_STREAMS_MAX = 50;

const ConversationsArgs = Schema.Struct({
  teamId: Schema.String,
  appStreamId: Schema.optional(Schema.String),
  excludedStreamIds: Schema.Array(Schema.String).pipe(Schema.maxItems(EXCLUDED_APP_STREAMS_MAX)),
}).pipe(WithPagination());

interface AppConversationsOptions {
  ctx: SessionCtx;
  teamId: string;
  appStreamId: string | undefined;
}

interface ConversationFilterOptions extends AppConversationsOptions {
  excludedStreamIds: ReadonlyArray<string>;
}

const appConversations = ({ ctx, teamId, appStreamId }: AppConversationsOptions) => {
  const accessible = builder.teamMessageBoardPost
    .where("teamId", "=", teamId)
    .where("appStreamId", "IS NOT", null)
    .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true });

  return appStreamId === undefined ? accessible : accessible.where("appStreamId", "=", appStreamId);
};

const filteredConversations = ({ excludedStreamIds, ...options }: ConversationFilterOptions) => {
  const conversations = appConversations(options);

  if (excludedStreamIds.length === 0) return conversations;

  return conversations.where("appStreamId", "NOT IN", excludedStreamIds);
};

const byLastAppActivity = <T extends Query<"teamMessageBoardPost", LiveSchema>>(
  query: T,
  { limit, dir, start }: PaginationArgs,
) =>
  paginate(query, { limit, dir, start, orderBy: "lastAppActivityAt" }).orderBy(
    "id",
    dir === "forward" ? "asc" : "desc",
  );

const withConversationRelated =
  (ctx: SessionCtx, teamId: string) =>
  <TReturn, TPinned extends string = never>(
    query: Query<"teamMessageBoardPost", LiveSchema, TReturn, TPinned>,
  ) =>
    query
      .related("author", withActorIdentity)
      .related("appStream")
      .related("subscribers", myPostSubByTeamId(ctx, teamId))
      .related("reactions", postReactions)
      .related("currentDecision")
      .related("latestDecisionRun")
      .related("counts");

const LogArgs = Schema.Struct({
  teamId: Schema.String,
  streamIds: Schema.optional(
    Schema.Array(Schema.String).pipe(
      Schema.minItems(1),
      Schema.maxItems(APP_STREAM_LOG_STREAMS_MAX),
    ),
  ),
  search: Schema.optional(SearchTermSchema),
  inclusive: Schema.optional(Schema.Boolean),
}).pipe(WithPagination());

interface CircleLogOptions {
  ctx: SessionCtx;
  teamId: string;
  search?: string;
}

interface LogFilterOptions extends CircleLogOptions {
  streamIds: ReadonlyArray<string> | undefined;
}

const circleLog = ({ ctx, teamId, search }: CircleLogOptions) => {
  const entries = builder.appStreamLogEntry
    .where("teamId", "=", teamId)
    .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true });

  if (search === undefined) {
    return entries.whereExists("post", (post) => post.where("teamId", "=", teamId));
  }

  const pattern = ilikeContains(search);

  return entries.whereExists("post", (post) =>
    post.where("teamId", "=", teamId).where(({ or, cmp, exists }) =>
      or(
        cmp("aiGeneratedTitle", "ILIKE", pattern),
        exists("card", (card) => card.where("titleText", "ILIKE", pattern)),
      ),
    ),
  );
};

const filteredLog = ({ streamIds, ...scope }: LogFilterOptions) => {
  const entries = circleLog(scope);

  return streamIds === undefined ? entries : entries.where("appStreamId", "IN", [...streamIds]);
};

const withLogEntry =
  ({ ctx, teamId }: CircleLogOptions) =>
  <TReturn, TPinned extends string = never>(
    query: Query<"appStreamLogEntry", LiveSchema, TReturn, TPinned>,
  ) =>
    query
      .related("appStream")
      .related("post", (post) =>
        post
          .where("teamId", "=", teamId)
          .related("author", withActorIdentity)
          .related("reactions", postReactions)
          .related("streamEntry"),
      )
      .related("comment", (comment) =>
        visibleComment(ctx)(comment)
          .related("author", withActorIdentity)
          .related("reactions", commentReactions),
      );

export const appStreamQueries = {
  forCircle: defineQuery(Schema.Struct({ teamId: Schema.String }), ({ args: { teamId }, ctx }) =>
    withAppStreamActivity(
      builder.appStream
        .where("teamId", "=", teamId)
        .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
        .related("subscriptions", mySubscription(ctx, teamId)),
    ).orderBy("createdAt", "asc"),
  ),
  mine: defineQuery(Schema.Undefined, ({ ctx }) =>
    withAppStreamActivity(
      builder.appStream
        .where("revokedAt", "IS", null)
        .whereExists("team", hasAccess(ctx))
        .related("subscriptions", (subscription) =>
          subscription.whereExists("teamMember", isTeamMember(ctx)).one(),
        ),
    ).orderBy("createdAt", "asc"),
  ),
  conversations: defineQuery(
    ConversationsArgs,
    ({ args: { teamId, appStreamId, excludedStreamIds, limit, dir, start }, ctx }) =>
      withConversationRelated(
        ctx,
        teamId,
      )(
        byLastAppActivity(filteredConversations({ ctx, teamId, appStreamId, excludedStreamIds }), {
          limit,
          dir,
          start,
        }),
      ),
  ),
  conversationCursors: defineQuery(
    ConversationsArgs,
    ({ args: { teamId, appStreamId, excludedStreamIds, limit, dir, start }, ctx }) =>
      byLastAppActivity(filteredConversations({ ctx, teamId, appStreamId, excludedStreamIds }), {
        limit,
        dir,
        start,
      }),
  ),
  conversationByPostId: defineQuery(
    Schema.Struct({ teamId: Schema.String, postId: Schema.String }),
    ({ args: { teamId, postId }, ctx }) =>
      withConversationRelated(
        ctx,
        teamId,
      )(appConversations({ ctx, teamId, appStreamId: undefined }).where("id", "=", postId)).one(),
  ),
  unseenConversations: defineQuery(
    Schema.Struct({
      teamId: Schema.String,
      appStreamId: Schema.optional(Schema.String),
      after: Schema.Number,
      limit: Schema.Int.pipe(Schema.between(1, UNSEEN_APP_CONVERSATIONS_MAX_LIMIT)),
    }),
    ({ args: { teamId, appStreamId, after, limit }, ctx }) =>
      appActivityAfter(after)(appConversations({ ctx, teamId, appStreamId }))
        .orderBy("lastAppActivityAt", "desc")
        .limit(limit),
  ),
  log: defineQuery(
    LogArgs,
    ({ args: { teamId, streamIds, search, inclusive, limit, dir, start }, ctx }) =>
      paginate(withLogEntry({ ctx, teamId })(filteredLog({ ctx, teamId, streamIds, search })), {
        dir,
        limit,
        start,
        inclusive,
        orderBy: "id",
      }),
  ),
  logEntry: defineQuery(
    Schema.Struct({ teamId: Schema.String, key: Schema.String }),
    ({ args: { teamId, key }, ctx }) =>
      withLogEntry({ ctx, teamId })(
        circleLog({ ctx, teamId }).where(({ or, cmp }) =>
          or(cmp("id", "=", key), cmp("commentId", "=", key)),
        ),
      ).one(),
  ),
};

export type AppStreamsForCircleResult = QueryResultType<typeof appStreamQueries.forCircle>;
export type MyAppStreamsResult = QueryResultType<typeof appStreamQueries.mine>;
export type AppConversationsResult = QueryResultType<typeof appStreamQueries.conversations>;
export type AppConversationByPostIdResult = QueryResultType<
  typeof appStreamQueries.conversationByPostId
>;
export type UnseenAppConversationsResult = QueryResultType<
  typeof appStreamQueries.unseenConversations
>;
export type AppStreamLogRow = QueryResultType<typeof appStreamQueries.log>[number];
export type AppStreamLogEntryResult = QueryResultType<typeof appStreamQueries.logEntry>;
