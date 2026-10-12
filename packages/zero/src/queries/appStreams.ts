import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  hasAccessToTeam,
  myPostSubByTeamId,
  mySubscription,
  type PaginationArgs,
  paginate,
  postReactions,
  type SessionCtx,
  WithPagination,
  withActorIdentity,
} from "#helpers/index";

const UNSEEN_APP_CONVERSATIONS_MAX_LIMIT = 500;
export const EXCLUDED_APP_STREAMS_MAX = 50;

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
      .related("latestDecisionRun");

export const appStreamQueries = {
  forCircle: defineQuery(Schema.Struct({ teamId: Schema.String }), ({ args: { teamId }, ctx }) =>
    builder.appStream
      .where("teamId", "=", teamId)
      .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
      .related("subscriptions", mySubscription(ctx, teamId))
      .orderBy("createdAt", "asc"),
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
      appConversations({ ctx, teamId, appStreamId })
        .where("lastAppActivityAt", ">", after)
        .orderBy("lastAppActivityAt", "desc")
        .limit(limit),
  ),
};

export type AppStreamsForCircleResult = QueryResultType<typeof appStreamQueries.forCircle>;
export type AppConversationsResult = QueryResultType<typeof appStreamQueries.conversations>;
export type AppConversationByPostIdResult = QueryResultType<
  typeof appStreamQueries.conversationByPostId
>;
export type UnseenAppConversationsResult = QueryResultType<
  typeof appStreamQueries.unseenConversations
>;
