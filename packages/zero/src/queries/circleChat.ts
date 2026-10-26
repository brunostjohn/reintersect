import type { QueryResultType } from "@reintersect/database/zero";
import { STRONG_PROPOSAL_MIN } from "@reintersect/chat-structuring/status";
import { ConversationPhaseSchema, LOOP_PHASES } from "@reintersect/effect/schema";
import { pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  type CircleChatScope,
  ConversationsTabSchema,
  inConversationsTab,
  withCardDetail,
  withCardSummary,
  withConversationFilters,
  withPaneEvent,
  withPaneEventKinds,
  withStreamCard,
  withStreamEntry,
} from "#helpers/circleChat";
import {
  CIRCLE_FILES_ORDER,
  CircleFileTypeSchema,
  inCircleFileType,
  matchingCircleFileSearch,
  withCircleFileRow,
} from "#helpers/circleFiles";
import {
  hasAccess,
  hasAccessFull,
  hasAccessToTeam,
  PaginationDir,
  paginate,
  visibleComment,
  WithPagination,
  withActorIdentity,
  withConnectionPeers,
  withReadState,
  withTeamHead,
} from "#helpers/index";
import { SearchTermSchema } from "#helpers/search";
import { circleStagedMessageQueries } from "#queries/stagedMessages";

export const CIRCLE_CHAT_PAGE_SIZE = 100;
export const CIRCLE_CHAT_PANE_PAGE_SIZE = 50;
export const CONVERSATIONS_PAGE_SIZE = 50;
export const CIRCLE_FILES_PAGE_SIZE = 60;
export const CIRCLE_BOARD_LIMIT = 300;
export const CIRCLE_CATCH_UP_LIMIT = 100;
export const CONVERSATION_FILTER_STATUSES_MAX = 50;
export const RECENT_CARDS_LIMIT = 50;

const CONVERSATIONS_ORDER = ["lastMessageAt", "id"] as const;

const ConversationsSortSchema = Schema.Literal("titleText");

const ConversationsCursor = Schema.NullOr(
  Schema.Struct({
    id: Schema.optional(Schema.NullOr(Schema.String)),
    lastMessageAt: Schema.optional(Schema.Number),
    titleText: Schema.optional(Schema.String),
  }),
);

const TEAM_ARGS = { teamId: Schema.String };

const CONVERSATION_FILTER_ARGS = {
  phases: Schema.optional(
    Schema.Array(ConversationPhaseSchema).pipe(Schema.maxItems(LOOP_PHASES.length)),
  ),
  circleStatusIds: Schema.optional(
    Schema.Array(Schema.String).pipe(Schema.maxItems(CONVERSATION_FILTER_STATUSES_MAX)),
  ),
  participant: Schema.optional(Schema.String),
  search: Schema.optional(SearchTermSchema),
};

interface ConversationScope extends CircleChatScope {
  readonly postId: string;
}

const circleStream = ({ ctx, teamId }: CircleChatScope) =>
  builder.circleStreamEntry
    .where("teamId", "=", teamId)
    .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true });

const teamCards = ({ ctx, teamId }: CircleChatScope) =>
  builder.conversationCard
    .where("teamId", "=", teamId)
    .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true });

const streamCards = (scope: CircleChatScope) => withStreamCard(scope.ctx)(teamCards(scope));

const circleCards = (scope: CircleChatScope) =>
  teamCards(scope).whereExists("post", (post) => post.where("mergedIntoPostId", "IS", null));

const circleCard = ({ postId, ...scope }: ConversationScope) =>
  teamCards(scope)
    .where("id", "=", postId)
    .whereExists("post", (post) =>
      post.where("id", "=", postId).where("mergedIntoPostId", "IS", null),
    );

const circleFiles = ({ ctx, teamId }: CircleChatScope) =>
  builder.fileUpload
    .where("teamId", "=", teamId)
    .where("status", "=", "Uploaded")
    .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true });

const conversationPaneEvents = ({ ctx, teamId, postId }: ConversationScope) =>
  withPaneEventKinds(ctx)(
    builder.teamMessageBoardPostEvent
      .where("rootPostId", "=", postId)
      .whereExists("rootPost", (post) =>
        post
          .where("id", "=", postId)
          .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
      ),
  );

export const circleChatQueries = {
  ...circleStagedMessageQueries,
  messageReference: defineQuery(
    Schema.Struct({ messageId: Schema.String }),
    ({ args: { messageId }, ctx }) =>
      visibleComment(ctx)(builder.teamMessageBoardPostComment.where("id", "=", messageId))
        .where("internal", "=", false)
        .whereExists("streamEntry")
        .whereExists("team", (team) => hasAccessFull(ctx)(team.where("orgId", "=", ctx.orgId)))
        .related("author", withActorIdentity)
        .related("team")
        .one(),
  ),
  stream: defineQuery(
    Schema.Struct({ ...TEAM_ARGS, inclusive: Schema.optional(Schema.Boolean) }).pipe(
      WithPagination(),
    ),
    ({ args: { teamId, inclusive, dir, limit, start }, ctx }) =>
      paginate(withStreamEntry({ ctx, teamId })(circleStream({ ctx, teamId })), {
        dir,
        limit,
        start,
        inclusive,
        orderBy: "id",
      }),
  ),
  streamEntry: defineQuery(
    Schema.Struct({ ...TEAM_ARGS, key: Schema.String }),
    ({ args: { teamId, key }, ctx }) =>
      withStreamEntry({ ctx, teamId })(
        circleStream({ ctx, teamId }).where(({ or, cmp }) =>
          or(cmp("id", "=", key), cmp("messageId", "=", key), cmp("callId", "=", key)),
        ),
      ).one(),
  ),
  relatedCard: defineQuery(Schema.Struct({ postId: Schema.String }), ({ args: { postId }, ctx }) =>
    builder.conversationCard
      .where("id", "=", postId)
      .whereExists("team", hasAccess(ctx))
      .related("team")
      .related("circleStatus")
      .one(),
  ),
  streamCard: defineQuery(
    Schema.Struct({ ...TEAM_ARGS, postId: Schema.String }),
    ({ args: { teamId, postId }, ctx }) =>
      streamCards({ ctx, teamId }).where("id", "=", postId).one(),
  ),
  recentCards: defineQuery(Schema.Struct(TEAM_ARGS), ({ args: { teamId }, ctx }) =>
    streamCards({ ctx, teamId })
      .orderBy("lastMessageAt", "desc")
      .orderBy("id", "desc")
      .limit(RECENT_CARDS_LIMIT),
  ),
  paneEvents: defineQuery(
    Schema.Struct({
      ...TEAM_ARGS,
      postId: Schema.String,
      inclusive: Schema.optional(Schema.Boolean),
    }).pipe(WithPagination()),
    ({ args: { teamId, postId, inclusive, dir, limit, start }, ctx }) =>
      paginate(withPaneEvent({ ctx, teamId })(conversationPaneEvents({ ctx, teamId, postId })), {
        dir,
        limit,
        start,
        inclusive,
        orderBy: "sortPath",
      }),
  ),
  paneEvent: defineQuery(
    Schema.Struct({ ...TEAM_ARGS, postId: Schema.String, rowKey: Schema.String }),
    ({ args: { teamId, postId, rowKey }, ctx }) =>
      withPaneEvent({ ctx, teamId })(
        conversationPaneEvents({ ctx, teamId, postId }).where(({ or, cmp }) =>
          or(cmp("id", "=", rowKey), cmp("replyId", "=", rowKey)),
        ),
      ).one(),
  ),
  paneDecisionEvent: defineQuery(
    Schema.Struct({ ...TEAM_ARGS, postId: Schema.String, decisionId: Schema.String }),
    ({ args: { teamId, postId, decisionId }, ctx }) =>
      conversationPaneEvents({ ctx, teamId, postId }).where("decisionId", "=", decisionId).one(),
  ),
  card: defineQuery(
    Schema.Struct({ ...TEAM_ARGS, postId: Schema.String }),
    ({ args: { teamId, postId }, ctx }) =>
      withCardDetail(ctx)(circleCard({ ctx, teamId, postId })).one(),
  ),
  conversations: defineQuery(
    Schema.Struct({
      ...TEAM_ARGS,
      tab: ConversationsTabSchema,
      since: Schema.optional(Schema.Number),
      ...CONVERSATION_FILTER_ARGS,
      sort: Schema.optional(ConversationsSortSchema),
      limit: Schema.Number,
      dir: PaginationDir,
      start: Schema.optional(ConversationsCursor),
      inclusive: Schema.optional(Schema.Boolean),
    }),
    ({ args: { teamId, tab, since, sort, dir, limit, start, inclusive, ...filters }, ctx }) =>
      paginate(
        withCardSummary({ ctx, teamId })(
          pipe(
            circleCards({ ctx, teamId }),
            inConversationsTab({ ctx, teamId, tab, since }),
            withConversationFilters(filters),
          ),
        ),
        {
          dir,
          limit,
          start,
          inclusive,
          orderBy: sort === undefined ? CONVERSATIONS_ORDER : [sort, "id"],
        },
      ),
  ),
  conversation: defineQuery(
    Schema.Struct({ ...TEAM_ARGS, postId: Schema.String }),
    ({ args: { teamId, postId }, ctx }) =>
      withCardSummary({ ctx, teamId })(circleCard({ ctx, teamId, postId })).one(),
  ),
  conversationView: defineQuery(
    Schema.Struct({
      ...TEAM_ARGS,
      ...CONVERSATION_FILTER_ARGS,
      tab: Schema.optional(ConversationsTabSchema),
      since: Schema.optional(Schema.Number),
    }),
    ({ args: { teamId, tab = "all", since, ...filters }, ctx }) =>
      withCardSummary({ ctx, teamId })(
        pipe(
          circleCards({ ctx, teamId }),
          inConversationsTab({ ctx, teamId, tab, since }),
          withConversationFilters(filters),
        ),
      )
        .orderBy("lastMessageAt", "desc")
        .orderBy("id", "desc"),
  ),
  board: defineQuery(Schema.Struct(TEAM_ARGS), ({ args: { teamId }, ctx }) =>
    withCardSummary({ ctx, teamId })(circleCards({ ctx, teamId }).where("phase", "!=", "quiet"))
      .orderBy("lastMessageAt", "desc")
      .limit(CIRCLE_BOARD_LIMIT),
  ),
  files: defineQuery(
    Schema.Struct({
      ...TEAM_ARGS,
      type: Schema.optional(CircleFileTypeSchema),
      search: Schema.optional(SearchTermSchema),
      inclusive: Schema.optional(Schema.Boolean),
    }).pipe(WithPagination()),
    ({ args: { teamId, type, search, dir, limit, start, inclusive }, ctx }) =>
      paginate(
        withCircleFileRow({ ctx, teamId })(
          pipe(
            circleFiles({ ctx, teamId }),
            inCircleFileType(type),
            matchingCircleFileSearch(search),
          ),
        ),
        { dir, limit, start, inclusive, orderBy: CIRCLE_FILES_ORDER },
      ),
  ),
  file: defineQuery(
    Schema.Struct({ ...TEAM_ARGS, id: Schema.String }),
    ({ args: { teamId, id }, ctx }) =>
      withCircleFileRow({ ctx, teamId })(circleFiles({ ctx, teamId }).where("id", "=", id)).one(),
  ),
  statuses: defineQuery(Schema.Struct(TEAM_ARGS), ({ args: { teamId }, ctx }) =>
    builder.circleStatus
      .where("teamId", "=", teamId)
      .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
      .where("state", "IN", ["proposed", "active"])
      .orderBy("position", "asc"),
  ),
  agreedNudges: defineQuery(Schema.Struct(TEAM_ARGS), ({ args: { teamId }, ctx }) =>
    circleCards({ ctx, teamId })
      .where("phase", "=", "agreed")
      .where("agreedProposalScore", ">=", STRONG_PROPOSAL_MIN)
      .whereExists("members", (member) =>
        member.where("memberId", "=", ctx.memberId).where("participant", "=", true),
      )
      .related("agreedMessage", (message) =>
        visibleComment(ctx)(message).related("author", withActorIdentity).related("streamEntry"),
      )
      .related("post", (post) =>
        post
          .related("latestDecisionRun")
          .related("nudgeDismissals", (dismissal) =>
            dismissal.where("memberId", "=", ctx.memberId).where("nudge", "=", "agreed"),
          ),
      )
      .orderBy("phaseChangedAt", "desc"),
  ),
  catchUp: defineQuery(
    Schema.Struct({ ...TEAM_ARGS, since: Schema.Number }),
    ({ args: { teamId, since }, ctx }) =>
      withCardSummary({ ctx, teamId })(
        circleCards({ ctx, teamId }).where("phaseChangedAt", ">", since),
      )
        .orderBy("phaseChangedAt", "desc")
        .limit(CIRCLE_CATCH_UP_LIMIT),
  ),
  membership: defineQuery(Schema.Struct(TEAM_ARGS), ({ args: { teamId }, ctx }) =>
    withReadState(
      builder.teamMember
        .where("teamId", "=", teamId)
        .where("memberId", "=", ctx.memberId)
        .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
    )
      .related("team", (team) => withTeamHead(withConnectionPeers(team)))
      .one(),
  ),
};

export type CircleChatStreamRow = QueryResultType<typeof circleChatQueries.stream>[number];
export type CircleChatStreamEntryRow = NonNullable<
  QueryResultType<typeof circleChatQueries.streamEntry>
>;
export type CircleChatRelatedCardRow = NonNullable<
  QueryResultType<typeof circleChatQueries.relatedCard>
>;
export type CircleChatStreamCardRow = NonNullable<
  QueryResultType<typeof circleChatQueries.streamCard>
>;
export type CircleChatRecentCardRow = QueryResultType<typeof circleChatQueries.recentCards>[number];
export type CircleChatPaneEventRow = QueryResultType<typeof circleChatQueries.paneEvents>[number];
export type CircleChatPaneEventByKeyRow = NonNullable<
  QueryResultType<typeof circleChatQueries.paneEvent>
>;
export type CircleChatCardRow = NonNullable<QueryResultType<typeof circleChatQueries.card>>;
export type CircleChatConversationRow = QueryResultType<
  typeof circleChatQueries.conversations
>[number];
export type CircleChatConversationByIdRow = NonNullable<
  QueryResultType<typeof circleChatQueries.conversation>
>;
export type CircleChatBoardRow = QueryResultType<typeof circleChatQueries.board>[number];
export type CircleChatFileRow = QueryResultType<typeof circleChatQueries.files>[number];
export type CircleChatStatusRow = QueryResultType<typeof circleChatQueries.statuses>[number];
export type CircleChatNudgeRow = QueryResultType<typeof circleChatQueries.agreedNudges>[number];
export type CircleChatCatchUpRow = QueryResultType<typeof circleChatQueries.catchUp>[number];
export type CircleChatMembershipRow = NonNullable<
  QueryResultType<typeof circleChatQueries.membership>
>;
