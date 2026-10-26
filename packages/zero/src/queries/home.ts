import type { QueryResultType } from "@reintersect/database/zero";
import { ULID_LENGTH, withUlidTimestamp } from "@reintersect/database/ulid";
import {
  HOME_BRIEF_MESSAGE_IDS_MAX,
  UNRENDERED_ACTIVITY_SUBJECT_KINDS,
} from "@reintersect/effect/schema";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  accessibleNarrowedAgentConversation,
  appActivityAfter,
  appStreamsWithEventsSince,
  hasAccess,
  inAccessiblePost,
  visibleComment,
  withActivityItemContext,
  withActorIdentity,
} from "#helpers/index";

export const HOME_RIVER_ITEMS_LIMIT = 100;

export const HOME_RIVER_STATUS_CHANGES_LIMIT = 500;

export const HOME_RIVER_AGENT_RUNS_LIMIT = 200;

export const HOME_AROUND_ENTRIES_PER_CIRCLE = 50;

export const HOME_AROUND_APP_CONVERSATIONS_PER_STREAM = 50;

export const HOME_SINCE_STATUS_CHANGES_LIMIT = 20;

export const HOME_SINCE_AGENT_RUNS_LIMIT = 12;

const SinceArgs = Schema.Struct({ since: Schema.Number, until: Schema.optional(Schema.Number) });

const upTo = (until: number | undefined) => until ?? Number.MAX_SAFE_INTEGER;

const SourceMessagesArgs = Schema.Struct({
  messageIds: Schema.Array(Schema.String).pipe(Schema.maxItems(HOME_BRIEF_MESSAGE_IDS_MAX)),
});

const ulidAt = (since: number) => withUlidTimestamp("0".repeat(ULID_LENGTH), since);

export const homeQueries = {
  state: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.memberActivityState.where("memberId", "=", ctx.memberId).one(),
  ),
  brief: defineQuery(
    Schema.Struct({ windowEndedAt: Schema.optional(Schema.Number) }),
    ({ args: { windowEndedAt }, ctx }) => {
      const mine = builder.memberBrief.where("memberId", "=", ctx.memberId);

      return windowEndedAt === undefined
        ? mine.orderBy("windowEndedAt", "desc").one()
        : mine.where("windowEndedAt", "=", windowEndedAt).one();
    },
  ),
  briefMessages: defineQuery(SourceMessagesArgs, ({ args: { messageIds }, ctx }) =>
    inAccessiblePost(ctx)(
      visibleComment(ctx)(builder.teamMessageBoardPostComment)
        .where("id", "IN", [...messageIds])
        .where("internal", "=", false),
    )
      .related("author", withActorIdentity)
      .related("team", (team) => hasAccess(ctx)(team))
      .related("streamEntry")
      .orderBy("createdAt", "asc")
      .orderBy("id", "asc"),
  ),
  briefAgentMessages: defineQuery(SourceMessagesArgs, ({ args: { messageIds }, ctx }) =>
    builder.memberAgentConversationEvent
      .where("id", "IN", [...messageIds])
      .where("parentId", "IS", null)
      .whereExists("conversation", accessibleNarrowedAgentConversation(ctx))
      .related("conversation", accessibleNarrowedAgentConversation(ctx))
      .related("userMessage", (message) =>
        message.related("author", (author) => author.related("user").one()),
      )
      .related("assistantMessage")
      .orderBy("id", "asc"),
  ),
  sinceStatusChanges: defineQuery(SinceArgs, ({ args: { since, until }, ctx }) =>
    builder.conversationStatusChange
      .where("createdAt", ">", since)
      .where("createdAt", "<=", upTo(until))
      .where("toPhase", "!=", "quiet")
      .where(({ cmp, or }) =>
        or(
          cmp("source", "=", "machine"),
          cmp("actorMemberId", "IS", null),
          cmp("actorMemberId", "!=", ctx.memberId),
        ),
      )
      .whereExists("team", hasAccess(ctx))
      .whereExists("card", (card) =>
        card.whereExists("post", (post) => post.where("mergedIntoPostId", "IS", null)),
      )
      .related("team")
      .related("toStatus")
      .related("actorMember", (member) => member.related("user").one())
      .related("card", (card) =>
        card
          .related("circleStatus")
          .related("post", (post) =>
            post.related("comments", (comment) =>
              visibleComment(ctx)(comment)
                .where("createdAt", ">", since)
                .where("internal", "=", false)
                .orderBy("createdAt", "desc")
                .limit(HOME_BRIEF_MESSAGE_IDS_MAX)
                .related("author"),
            ),
          ),
      )
      .orderBy("createdAt", "desc")
      .limit(HOME_SINCE_STATUS_CHANGES_LIMIT),
  ),
  sinceAgentRuns: defineQuery(SinceArgs, ({ args: { since, until }, ctx }) =>
    builder.memberAgentConversation
      .where("memberId", "=", ctx.memberId)
      .where("organizationId", "=", ctx.orgId)
      .where("deletedAt", "IS", null)
      .where("parentId", "IS", null)
      .where("lastRespondedAt", ">", since)
      .where("lastRespondedAt", "<=", upTo(until))
      .related("events", (event) =>
        event
          .where("parentId", "IS", null)
          .where(({ cmp, or }) =>
            or(cmp("userMessageId", "IS NOT", null), cmp("assistantMessageId", "IS NOT", null)),
          )
          .orderBy("id", "desc")
          .limit(HOME_BRIEF_MESSAGE_IDS_MAX)
          .related("userMessage"),
      )
      .related("state")
      .orderBy("lastRespondedAt", "desc")
      .limit(HOME_SINCE_AGENT_RUNS_LIMIT),
  ),
  riverItems: defineQuery(SinceArgs, ({ args: { since }, ctx }) =>
    withActivityItemContext(ctx)(
      builder.activityItem
        .where("memberId", "=", ctx.memberId)
        .where("subjectKind", "NOT IN", [...UNRENDERED_ACTIVITY_SUBJECT_KINDS])
        .where("deletedAt", "IS", null)
        .where("snoozedUntil", "IS", null)
        .where("snoozeUntilReply", "=", false)
        .where("hasOpenRequest", "=", false)
        .where("unread", "=", true)
        .where("lastEventAt", ">", since),
    )
      .orderBy("lastEventAt", "desc")
      .limit(HOME_RIVER_ITEMS_LIMIT),
  ),
  riverStatusChanges: defineQuery(SinceArgs, ({ args: { since, until }, ctx }) =>
    builder.conversationStatusChange
      .where("createdAt", ">", since)
      .where("createdAt", "<=", upTo(until))
      .where("toPhase", "!=", "quiet")
      .whereExists("team", hasAccess(ctx))
      .whereExists("card")
      .related("team")
      .related("card", (card) => card.related("circleStatus"))
      .related("toStatus")
      .related("actorMember", (member) => member.related("user").one())
      .orderBy("createdAt", "desc")
      .limit(HOME_RIVER_STATUS_CHANGES_LIMIT),
  ),
  riverAgentRuns: defineQuery(SinceArgs, ({ args: { since, until }, ctx }) =>
    builder.memberAgentConversation
      .where("memberId", "=", ctx.memberId)
      .where("organizationId", "=", ctx.orgId)
      .where("deletedAt", "IS", null)
      .where("parentId", "IS", null)
      .where("lastRespondedAt", ">", since)
      .where("lastRespondedAt", "<=", upTo(until))
      .orderBy("lastRespondedAt", "desc")
      .limit(HOME_RIVER_AGENT_RUNS_LIMIT),
  ),
  aroundCircles: defineQuery(SinceArgs, ({ args: { since }, ctx }) =>
    builder.teamMember
      .where("memberId", "=", ctx.memberId)
      .where("disabled", "=", false)
      .where("joinedAt", "IS NOT", null)
      .whereExists(
        "member",
        (member) => member.where("id", "=", ctx.memberId).where("deactivated", "=", false),
        { scalar: true },
      )
      .related("team", (team) =>
        team
          .related("streamEntries", (entry) =>
            entry
              .where("id", ">", ulidAt(since))
              .orderBy("id", "desc")
              .limit(HOME_AROUND_ENTRIES_PER_CIRCLE),
          )
          .related("appStreams", (stream) =>
            appStreamsWithEventsSince(stream.where("revokedAt", "IS", null), since).related(
              "conversations",
              (conversation) =>
                appActivityAfter(since)(conversation)
                  .orderBy("lastAppActivityAt", "desc")
                  .limit(HOME_AROUND_APP_CONVERSATIONS_PER_STREAM),
            ),
          ),
      ),
  ),
};

export type HomeStateRow = NonNullable<QueryResultType<typeof homeQueries.state>>;
export type HomeBriefRow = NonNullable<QueryResultType<typeof homeQueries.brief>>;
export type HomeRiverItemRow = QueryResultType<typeof homeQueries.riverItems>[number];
export type HomeRiverStatusChangeRow = QueryResultType<
  typeof homeQueries.riverStatusChanges
>[number];
export type HomeRiverAgentRunRow = QueryResultType<typeof homeQueries.riverAgentRuns>[number];
export type HomeAroundCircleRow = QueryResultType<typeof homeQueries.aroundCircles>[number];
export type HomeBriefMessageRow = QueryResultType<typeof homeQueries.briefMessages>[number];
export type HomeBriefAgentMessageRow = QueryResultType<
  typeof homeQueries.briefAgentMessages
>[number];
export type HomeSinceStatusChangeRow = QueryResultType<
  typeof homeQueries.sinceStatusChanges
>[number];
export type HomeSinceAgentRunRow = QueryResultType<typeof homeQueries.sinceAgentRuns>[number];
