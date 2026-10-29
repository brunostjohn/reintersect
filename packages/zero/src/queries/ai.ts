import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import {
  COMPACTION_SYSTEM_EVENT_KIND,
  EXECUTE_SYSTEM_EVENT_KIND,
} from "@reintersect/database/browser";
import { STORY_MESSAGE_RUN_MAX_MESSAGES } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { accessibleAgentConversationEvents } from "#helpers/agentConversationQuery";
import {
  AgentConversationFilterSchema,
  accessibleAgentConversation,
  accessibleAgentConversationById,
  accessibleAgentTranscriptById,
  EXECUTE_CONVERSATIONS_FOR_POST_LIMIT,
  executeConversations,
  hasAccess,
  hasAccessToTeam,
  ownedAgentConversation,
  paginateOptional,
  pendingToolApprovals,
  readableCodingCommandById,
  visibleAgentConversationPins,
  WithPagination,
  withCodingRelated,
  withConversationFilter,
  withConversationRelated,
  withEventMessageRelated,
  withSidebarConversationRelated,
} from "#helpers/index";
import { ilikeContains, SearchLimitSchema, SearchTermSchema } from "#helpers/search";
import { AGENT_CONVERSATION_PIN_LIMIT } from "#mutations/agentConversationPin";

export const UNFINISHED_CONVERSATIONS_QUERY_LIMIT = 40;

export const AGENT_CONVERSATION_FILTER_COUNT_LIMIT = 100;

export const CONVERSATION_TASKS_QUERY_LIMIT = 50;

export const CONVERSATION_RUNNING_TASKS_LIMIT = 50;

const EXECUTED_BY_ME_DEFAULT_LIMIT = 1;

const ANY_EXECUTE_VISIBLE_DEFAULT_LIMIT = 1;

const SEARCH_CONVERSATIONS_DEFAULT_LIMIT = 8;

const CHAT_CARD_PARTICIPANT_LIMIT = 3;

const LISTED_SUMMARY_LIMIT = 1;

const withListedOutcome = <TReturn>(q: Query<"memberAgentConversation", LiveSchema, TReturn>) =>
  withCodingRelated(q).related("summaries", (summary) =>
    summary.where("deletedAt", "IS", null).orderBy("createdAt", "desc").limit(LISTED_SUMMARY_LIMIT),
  );

export const aiQueries = {
  modelProviders: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.thirdPartyModelAuth.where("userId", "=", ctx.userId).related("scopedLimits"),
  ),
  limitSchedule: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.modelLimitSchedule.where("userId", "=", ctx.userId).one(),
  ),
  conversation: defineQuery(
    Schema.Struct({
      id: Schema.String,
    }),
    ({ args: { id }, ctx }) =>
      withConversationRelated(ctx)(
        accessibleAgentConversationById(
          ctx,
          id,
        )(builder.memberAgentConversation).where("parentId", "IS", null),
      ).one(),
  ),
  listedConversation: defineQuery(
    Schema.Struct({
      id: Schema.String,
      filter: Schema.optional(AgentConversationFilterSchema),
    }),
    ({ args: { id, filter }, ctx }) =>
      withListedOutcome(
        withConversationRelated(ctx)(
          withConversationFilter(
            filter,
            ctx,
          )(
            accessibleAgentConversationById(
              ctx,
              id,
            )(builder.memberAgentConversation).where("parentId", "IS", null),
          ),
        ),
      ).one(),
  ),
  conversationsByIds: defineQuery(
    Schema.Struct({ ids: Schema.Array(Schema.String) }),
    ({ args: { ids }, ctx }) =>
      withListedOutcome(
        withConversationRelated(ctx)(
          accessibleAgentConversation(ctx)(builder.memberAgentConversation)
            .where("parentId", "IS", null)
            .where("id", "IN", [...ids]),
        ),
      ),
  ),
  conversationsForPost: defineQuery(
    Schema.Struct({
      postId: Schema.String,
      teamId: Schema.String,
    }),
    ({ args: { postId, teamId }, ctx }) =>
      executeConversations(ctx)(
        builder.memberAgentConversation
          .where("initiatedFromPostId", "=", postId)
          .whereExists(
            "initiatedFromPost",
            (post) =>
              post
                .where("id", "=", postId)
                .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
            { flip: false },
          ),
      )
        .related("member", (member) => member.related("user"))
        .related("mutes", (mute) => mute.where("memberId", "=", ctx.memberId).one())
        .related("assistantMessages", (message) => message.orderBy("createdAt", "desc").limit(1))
        .related("toolApprovals", pendingToolApprovals)
        .related("state")
        .limit(EXECUTE_CONVERSATIONS_FOR_POST_LIMIT),
  ),
  executionPreview: defineQuery(Schema.Struct({ id: Schema.String }), ({ args: { id }, ctx }) =>
    executeConversations(ctx)(builder.memberAgentConversation.where("id", "=", id))
      .related("member", (member) => member.related("user"))
      .related("mutes", (mute) => mute.where("memberId", "=", ctx.memberId).one())
      .related("assistantMessages", (message) => message.orderBy("createdAt", "desc").limit(1))
      .related("toolApprovals", pendingToolApprovals)
      .related("initiatedFromPost", (post) => post.whereExists("team", hasAccess(ctx)).one())
      .related("state")
      .one(),
  ),
  chatCard: defineQuery(Schema.Struct({ id: Schema.String }), ({ args: { id }, ctx }) =>
    accessibleAgentConversationById(
      ctx,
      id,
    )(builder.memberAgentConversation)
      .where("purpose", "=", "chat")
      .related("member", (member) => member.related("user"))
      .related("participants", (participant) =>
        participant
          .orderBy("lastParticipatedAt", "desc")
          .limit(CHAT_CARD_PARTICIPANT_LIMIT)
          .related("member", (member) => member.related("user")),
      )
      .related("summaries", (summary) =>
        summary.where("deletedAt", "IS", null).orderBy("createdAt", "desc").limit(1),
      )
      .related("state")
      .one(),
  ),
  threadChat: defineQuery(Schema.Struct({ replyId: Schema.String }), ({ args: { replyId }, ctx }) =>
    accessibleAgentConversation(ctx)(builder.memberAgentConversation)
      .where("initiatedFromReplyId", "=", replyId)
      .where("purpose", "=", "chat")
      .where("deletedAt", "IS", null)
      .orderBy("createdAt", "asc")
      .one(),
  ),
  executedByMe: defineQuery(
    Schema.Struct({ limit: Schema.optional(Schema.Number) }),
    ({ args: { limit }, ctx }) =>
      builder.memberAgentConversation
        .where("memberId", "=", ctx.memberId)
        .where("purpose", "=", "execute")
        .orderBy("createdAt", "desc")
        .limit(limit ?? EXECUTED_BY_ME_DEFAULT_LIMIT),
  ),
  anyExecuteVisible: defineQuery(
    Schema.Struct({ limit: Schema.optional(Schema.Number) }),
    ({ args: { limit }, ctx }) =>
      executeConversations(ctx)(builder.memberAgentConversation).limit(
        limit ?? ANY_EXECUTE_VISIBLE_DEFAULT_LIMIT,
      ),
  ),
  conversationFilterCount: defineQuery(
    Schema.Struct({ filter: AgentConversationFilterSchema }),
    ({ args: { filter }, ctx }) =>
      withConversationFilter(
        filter,
        ctx,
      )(
        filter === "sharedByMe"
          ? ownedAgentConversation(ctx)(builder.memberAgentConversation)
          : accessibleAgentConversation(ctx)(builder.memberAgentConversation),
      ).limit(AGENT_CONVERSATION_FILTER_COUNT_LIMIT),
  ),
  conversations: defineQuery(
    Schema.Struct({
      filter: Schema.optional(AgentConversationFilterSchema),
    }).pipe(WithPagination({ optional: true })),
    ({ args: { filter, limit, start, dir }, ctx }) =>
      paginateOptional(
        withListedOutcome(
          withConversationRelated(ctx)(
            withConversationFilter(
              filter,
              ctx,
            )(
              accessibleAgentConversation(ctx)(builder.memberAgentConversation).where(
                "parentId",
                "IS",
                null,
              ),
            ),
          ),
        ),
        {
          limit,
          dir,
          start,
          orderBy: "lastMessageAt",
        },
      ),
  ),
  searchConversations: defineQuery(
    Schema.Struct({ search: SearchTermSchema, limit: Schema.optional(SearchLimitSchema) }),
    ({ args: { search, limit }, ctx }) =>
      accessibleAgentConversation(ctx)(builder.memberAgentConversation)
        .where("parentId", "IS", null)
        .where("title", "ILIKE", ilikeContains(search))
        .related("member", (member) => member.related("user"))
        .orderBy("lastMessageAt", "desc")
        .limit(limit ?? SEARCH_CONVERSATIONS_DEFAULT_LIMIT),
  ),
  sidebarConversations: defineQuery(
    Schema.Struct({
      excludedConversationIds: Schema.optional(Schema.Array(Schema.String)),
    }).pipe(WithPagination({ optional: true })),
    ({ args: { limit, start, dir, excludedConversationIds = [] }, ctx }) =>
      paginateOptional(
        builder.memberAgentConversationParticipant
          .where("memberId", "=", ctx.memberId)
          .where("conversationId", "NOT IN", excludedConversationIds)
          .whereExists(
            "conversation",
            (conversation) =>
              accessibleAgentConversation(ctx)(conversation)
                .where("parentId", "IS", null)
                .where("archivedAt", "IS", null),
            { flip: false },
          )
          .related("conversation", withSidebarConversationRelated(ctx)),
        {
          limit,
          dir,
          start,
          orderBy: "lastParticipatedAt",
        },
      ),
  ),
  pinnedConversations: defineQuery(Schema.Struct({}), ({ ctx }) =>
    visibleAgentConversationPins(ctx)(builder.memberAgentConversationPin)
      .related("conversation", withSidebarConversationRelated(ctx))
      .limit(AGENT_CONVERSATION_PIN_LIMIT),
  ),
  unfinishedConversations: defineQuery(
    Schema.Struct({ since: Schema.Number }),
    ({ args: { since }, ctx }) =>
      builder.memberAgentConversationParticipant
        .where("memberId", "=", ctx.memberId)
        .where("lastParticipatedAt", ">=", since)
        .whereExists(
          "conversation",
          (conversation) =>
            accessibleAgentConversation(ctx)(conversation)
              .where("parentId", "IS", null)
              .where("archivedAt", "IS", null),
          { flip: false },
        )
        .related("conversation", (conversation) =>
          withCodingRelated(
            conversation
              .related("readStates", (read) => read.where("memberId", "=", ctx.memberId).one())
              .related("toolApprovals", pendingToolApprovals)
              .related("state"),
          ),
        )
        .orderBy("lastParticipatedAt", "desc")
        .orderBy("id", "desc")
        .limit(UNFINISHED_CONVERSATIONS_QUERY_LIMIT),
  ),
  conversationEvents: defineQuery(
    Schema.Struct({
      conversationId: Schema.String,
    }).pipe(WithPagination({ optional: true })),
    ({ args: { conversationId, limit, start, dir }, ctx }) =>
      paginateOptional(
        withEventMessageRelated(ctx)(
          accessibleAgentConversationEvents(
            ctx,
            conversationId,
          )(builder.memberAgentConversationEvent).where(({ or, cmp, exists }) =>
            or(
              cmp("userMessageId", "IS NOT", null),
              cmp("assistantMessageId", "IS NOT", null),
              cmp("assistantSegmentId", "IS NOT", null),
              exists("systemEvent", (systemEvent) =>
                systemEvent.where("kind", "IN", [
                  COMPACTION_SYSTEM_EVENT_KIND,
                  EXECUTE_SYSTEM_EVENT_KIND,
                ]),
              ),
            ),
          ),
        ),
        { limit, dir, start, orderBy: "sortPath" },
      ),
  ),
  conversationMessages: defineQuery(
    Schema.Struct({ conversationId: Schema.String }).pipe(WithPagination({ optional: true })),
    ({ args: { conversationId, limit, start, dir }, ctx }) =>
      paginateOptional(
        withEventMessageRelated(ctx)(
          accessibleAgentConversationEvents(
            ctx,
            conversationId,
          )(builder.memberAgentConversationEvent)
            .where("parentId", "IS", null)
            .where(({ or, cmp, exists }) =>
              or(
                cmp("userMessageId", "IS NOT", null),
                cmp("assistantMessageId", "IS NOT", null),
                exists("systemEvent", (systemEvent) =>
                  systemEvent.where("kind", "=", "compaction"),
                ),
              ),
            ),
        ),
        { limit, dir, start, orderBy: "sortPath" },
      ),
  ),
  chainItems: defineQuery(
    Schema.Struct({ conversationId: Schema.String, segmentId: Schema.String }),
    ({ args: { conversationId, segmentId }, ctx }) =>
      builder.memberAgentConversationAssistantItem
        .where("conversationId", "=", conversationId)
        .where("segmentId", "=", segmentId)
        .where("hidden", "=", false)
        .whereExists("conversation", accessibleAgentTranscriptById(ctx, conversationId), {
          flip: false,
        })
        .orderBy("partIndex", "asc"),
  ),
  turnTextSegments: defineQuery(
    Schema.Struct({ conversationId: Schema.String, messageId: Schema.String }),
    ({ args: { conversationId, messageId }, ctx }) =>
      builder.memberAgentConversationAssistantSegment
        .where("conversationId", "=", conversationId)
        .where("assistantMessageId", "=", messageId)
        .where("kind", "=", "text")
        .whereExists("conversation", accessibleAgentTranscriptById(ctx, conversationId), {
          flip: false,
        })
        .orderBy("anchor", "asc"),
  ),
  chainItemDetail: defineQuery(
    Schema.Struct({ conversationId: Schema.String, itemId: Schema.String }),
    ({ args: { conversationId, itemId }, ctx }) =>
      builder.memberAgentConversationAssistantItemDetail
        .where("itemId", "=", itemId)
        .where("conversationId", "=", conversationId)
        .whereExists("conversation", accessibleAgentTranscriptById(ctx, conversationId), {
          flip: false,
        })
        .one(),
  ),
  queuedMessages: defineQuery(
    Schema.Struct({
      conversationId: Schema.String,
    }),
    ({ args: { conversationId }, ctx }) =>
      builder.memberAgentConversationQueuedMessage
        .where("conversationId", "=", conversationId)
        .where("kind", "IN", ["Queued", "Compact"])
        .where("status", "IN", ["Pending", "Claimed"])
        .whereExists("conversation", accessibleAgentConversationById(ctx, conversationId))
        .related("author", (author) => author.related("user"))
        .orderBy("position", "asc")
        .orderBy("id", "asc"),
  ),
  queuedMessageAttachments: defineQuery(
    Schema.Struct({
      conversationId: Schema.String,
    }),
    ({ args: { conversationId }, ctx }) =>
      builder.fileUpload
        .where("agentConversationId", "=", conversationId)
        .where("status", "IN", ["Pending", "Uploaded"])
        .whereExists("agentConversation", accessibleAgentConversationById(ctx, conversationId))
        .orderBy("createdAt", "asc"),
  ),
  conversationEventByMessageId: defineQuery(
    Schema.Struct({
      conversationId: Schema.String,
      messageId: Schema.String,
    }),
    ({ args: { conversationId, messageId }, ctx }) =>
      withEventMessageRelated(ctx)(
        accessibleAgentConversationEvents(
          ctx,
          conversationId,
        )(builder.memberAgentConversationEvent).where(({ or, cmp }) =>
          or(cmp("userMessageId", "=", messageId), cmp("assistantMessageId", "=", messageId)),
        ),
      ).one(),
  ),
  messagesByIds: defineQuery(
    Schema.Struct({
      conversationId: Schema.String,
      ids: Schema.Array(Schema.String).pipe(Schema.maxItems(STORY_MESSAGE_RUN_MAX_MESSAGES)),
    }),
    ({ args: { conversationId, ids }, ctx }) =>
      withEventMessageRelated(ctx)(
        accessibleAgentConversationEvents(
          ctx,
          conversationId,
        )(builder.memberAgentConversationEvent)
          .where("id", "IN", [...ids])
          .where("parentId", "IS", null),
      ).orderBy("sortPath", "asc"),
  ),
  codingPreviews: defineQuery(
    Schema.Struct({
      conversationId: Schema.String,
    }),
    ({ args: { conversationId }, ctx }) =>
      builder.memberAgentConversationCodingPreview
        .whereExists("sandbox", (sandbox) =>
          sandbox
            .where("conversationId", "=", conversationId)
            .whereExists("conversation", accessibleAgentConversationById(ctx, conversationId)),
        )
        .related("sandbox")
        .orderBy("port", "asc"),
  ),
  codingSandbox: defineQuery(
    Schema.Struct({
      conversationId: Schema.String,
    }),
    ({ args: { conversationId }, ctx }) =>
      builder.memberAgentConversationCodingSandbox
        .where("conversationId", "=", conversationId)
        .whereExists("conversation", accessibleAgentConversationById(ctx, conversationId))
        .one(),
  ),
  codingCommand: defineQuery(
    Schema.Struct({
      conversationId: Schema.String,
      commandId: Schema.String,
    }),
    ({ args: { conversationId, commandId }, ctx }) =>
      readableCodingCommandById(ctx, { conversationId, commandId })(
        builder.memberAgentConversationCodingCommand,
      ).one(),
  ),
  conversationTask: defineQuery(
    Schema.Struct({
      conversationId: Schema.String,
      taskId: Schema.String,
    }),
    ({ args: { conversationId, taskId }, ctx }) =>
      builder.memberAgentConversationTask
        .where("id", "=", taskId)
        .where("conversationId", "=", conversationId)
        .whereExists("conversation", accessibleAgentConversationById(ctx, conversationId))
        .one(),
  ),
  conversationTasks: defineQuery(
    Schema.Struct({
      conversationId: Schema.String,
    }),
    ({ args: { conversationId }, ctx }) =>
      builder.memberAgentConversationTask
        .where("conversationId", "=", conversationId)
        .whereExists("conversation", accessibleAgentConversationById(ctx, conversationId))
        .orderBy("startedAt", "desc")
        .orderBy("id", "desc")
        .limit(CONVERSATION_TASKS_QUERY_LIMIT),
  ),
  conversationRunningTasks: defineQuery(
    Schema.Struct({
      conversationId: Schema.String,
    }),
    ({ args: { conversationId }, ctx }) =>
      builder.memberAgentConversationTask
        .where("conversationId", "=", conversationId)
        .where("state", "=", "Running")
        .whereExists("conversation", accessibleAgentConversationById(ctx, conversationId))
        .orderBy("startedAt", "desc")
        .orderBy("id", "desc")
        .limit(CONVERSATION_RUNNING_TASKS_LIMIT),
  ),
};

export type UnfinishedConversationsResult = QueryResultType<
  typeof aiQueries.unfinishedConversations
>;

export type ExecutedByMeResult = QueryResultType<typeof aiQueries.executedByMe>;

export type AnyExecuteVisibleResult = QueryResultType<typeof aiQueries.anyExecuteVisible>;

export type QueuedMessageAttachmentsResult = QueryResultType<
  typeof aiQueries.queuedMessageAttachments
>;

export type AgentMessagesByIdsResult = QueryResultType<typeof aiQueries.messagesByIds>;
