import type { ExpressionBuilder, LiveSchema, Query } from "@reintersect/database/zero";
import type { ConversationPhase } from "@reintersect/effect/schema";
import type { SessionCtx, WithMemberId } from "./types";
import { Array, Match, Schema } from "effect";
import { withActorIdentity } from "./actor";
import {
  accessibleAgentConversation,
  accessibleNarrowedAgentConversation,
} from "./agentConversation";
import { executeConversationsChip, withConversationFilter } from "./agentConversationQuery";
import { commentReactions, visibleComment } from "./comment";
import { externalWaitHistory, openExternalWaits } from "./externalWait";
import { circleHostedBlockMirrors, circleHostedBlocks } from "./integrationBlock";
import { inAccessibleTeam, inAccessibleTeamBySession, postReactions } from "./post";
import { ilikeContains } from "./search";
import { hasAccess } from "./team";
import { isActiveTeamMemberBySession } from "./teamMember";
import { withConversationState, withPostCounts } from "./turnState";
import { readableVoiceMemo, voiceMemoPreviews } from "./voiceMemo";

export const ConversationsTabSchema = Schema.Literal("all", "needsMe", "agentWorking", "doneSince");

export type ConversationsTab = typeof ConversationsTabSchema.Type;

export interface CircleChatScope {
  readonly ctx: SessionCtx;
  readonly teamId: string;
}

const PANE_EVENT_KINDS = [
  "reply",
  "postResolved",
  "postDecisionUpdated",
  "callStarted",
  "callEnded",
  "callMoved",
  "callTopic",
  "voiceMemoTopic",
  "agentExecutionStarted",
] as const;

const CARD_STATUS_HISTORY_LIMIT = 20;

const WAITING_ON_PREVIEW_LIMIT = 8;

const ANCHOR_REPLIER_LIMIT = 4;

const uploadedAttachments = <T extends Query<"fileUpload", LiveSchema>>(q: T) =>
  q.where("status", "=", "Uploaded").orderBy("createdAt", "asc");

const withCardHeadline =
  (ctx: WithMemberId) =>
  <TReturn>(q: Query<"conversationCard", LiveSchema, TReturn>) =>
    q.related("circleStatus").related("statusChanges", (change) =>
      change
        .orderBy("createdAt", "desc")
        .limit(1)
        .related("whyMessage", (message) =>
          visibleComment(ctx)(message).related("author", withActorIdentity),
        ),
    );

export const withStreamCard =
  (ctx: WithMemberId) =>
  <TReturn>(q: Query<"conversationCard", LiveSchema, TReturn>) =>
    withCardHeadline(ctx)(q)
      .related("members", (member) =>
        member
          .where("waitingOn", "=", true)
          .limit(WAITING_ON_PREVIEW_LIMIT)
          .related("member", (waiting) => waiting.related("user").one()),
      )
      .related("externalWaits", openExternalWaits);

const withAnchorCard =
  (ctx: WithMemberId) =>
  <TReturn>(q: Query<"conversationCard", LiveSchema, TReturn>) =>
    withCardHeadline(ctx)(q)
      .related("members", (member) =>
        member
          .where(({ or, cmp }) => or(cmp("waitingOn", "=", true), cmp("participant", "=", true)))
          .orderBy("waitingOn", "desc")
          .orderBy("lastMessageAt", "desc")
          .limit(WAITING_ON_PREVIEW_LIMIT + ANCHOR_REPLIER_LIMIT)
          .related("member", (person) => person.related("user").one()),
      )
      .related("externalWaits", openExternalWaits);

const withMemberIdentity = <T extends Query<"conversationMember", LiveSchema>>(q: T) =>
  q.related("member", (member) => member.related("user").one());

const withCallCard =
  (teamId: string) =>
  <TReturn>(q: Query<"call", LiveSchema, TReturn>) =>
    q
      .where("teamId", "=", teamId)
      .related("createdBy", (member) => member.related("user").one())
      .related("post")
      .related("participants");

const withProactive =
  (ctx: WithMemberId) =>
  <TReturn>(q: Query<"proactiveMessage", LiveSchema, TReturn>) =>
    q.related("decision", (decision) =>
      decision
        .whereExists("post", inAccessibleTeam(ctx))
        .related("post", (post) => post.related("team")),
    );

export const withAppInvocationHeader = <TReturn>(q: Query<"appInvocation", LiveSchema, TReturn>) =>
  q.related("invoker", (member) => member.related("user")).related("app");

const readableMessage =
  (ctx: SessionCtx) =>
  <TReturn>(q: Query<"teamMessageBoardPostComment", LiveSchema, TReturn>) =>
    visibleComment(ctx)(q)
      .where("internal", "=", false)
      .where(({ or, exists }) =>
        or(exists("post", inAccessibleTeam(ctx)), exists("team", hasAccess(ctx))),
      );

const withReplyHint =
  (ctx: SessionCtx) =>
  <TReturn>(q: Query<"postReplyHint", LiveSchema, TReturn>) =>
    q
      .where("status", "=", "answered")
      .related("sources", (source) =>
        source.related("message", (message) =>
          readableMessage(ctx)(message).related("author", withActorIdentity),
        ),
      );

const withMessageBody =
  (scope: CircleChatScope) =>
  <TReturn>(q: Query<"teamMessageBoardPostComment", LiveSchema, TReturn>) =>
    q
      .related("author", withActorIdentity)
      .related("reactions", commentReactions)
      .related("attachments", uploadedAttachments)
      .related("voiceMemos", voiceMemoPreviews)
      .related("hint", withReplyHint(scope.ctx))
      .related("appInvocationResult", withAppInvocationHeader)
      .related("integrationBlocks", circleHostedBlocks(scope))
      .related("integrationBlockMirrors", circleHostedBlockMirrors(scope))
      .related("replyToMessage", (reply) =>
        visibleComment(scope.ctx)(reply)
          .where("teamId", "=", scope.teamId)
          .related("author", withActorIdentity)
          .related("streamEntry"),
      );

export const withChatMessage =
  ({ ctx, teamId }: CircleChatScope) =>
  <TReturn>(q: Query<"teamMessageBoardPostComment", LiveSchema, TReturn>) =>
    withMessageBody({ ctx, teamId })(visibleComment(ctx)(q.where("teamId", "=", teamId)))
      .related("proactive", withProactive(ctx))
      .related("continuedInConversations", (run) =>
        executeConversationsChip(ctx)(run).related("member", (member) =>
          member.related("user").one(),
        ),
      );

export const withStreamEntry =
  (scope: CircleChatScope) =>
  <T extends Query<"circleStreamEntry", LiveSchema>>(q: T) =>
    q
      .related("message", withChatMessage(scope))
      .related("post", (post) =>
        withPostCounts(post)
          .where("teamId", "=", scope.teamId)
          .related("author", withActorIdentity)
          .related("reactions", postReactions)
          .related("card", withAnchorCard(scope.ctx)),
      )
      .related("call", withCallCard(scope.teamId));

export const withPaneEventKinds =
  (ctx: SessionCtx) =>
  <T extends Query<"teamMessageBoardPostEvent", LiveSchema>>(q: T) =>
    q.where(({ or, and, cmp, exists }) =>
      or(
        cmp("kind", "IN", [...PANE_EVENT_KINDS]),
        and(
          cmp("kind", "=", "postMentioned"),
          exists("sourcePost", (sourcePost) => inAccessibleTeamBySession(ctx)(sourcePost), {
            flip: false,
          }),
        ),
      ),
    );

export const withPaneEvent =
  ({ ctx, teamId }: CircleChatScope) =>
  <T extends Query<"teamMessageBoardPostEvent", LiveSchema>>(q: T) =>
    q
      .related("reply", (reply) =>
        withMessageBody({ ctx, teamId })(visibleComment(ctx)(reply)).related("streamEntry"),
      )
      .related("sourcePost", (post) => post.related("team"))
      .related("sourceComment", (comment) =>
        visibleComment(ctx)(comment).related("author", withActorIdentity),
      )
      .related("agentConversation", (conversation) =>
        withConversationState(accessibleNarrowedAgentConversation(ctx)(conversation)),
      )
      .related("actorMember", (member) => member.related("user"))
      .related("call", withCallCard(teamId))
      .related("callMirror")
      .related("voiceMemo", (memo) =>
        readableVoiceMemo(ctx)(memo).related("sender", (member) => member.related("user")),
      )
      .related("actor", withActorIdentity);

const withCardPeople = <T extends Query<"conversationCard", LiveSchema>>(q: T) =>
  q
    .related("circleStatus")
    .related("members", withMemberIdentity)
    .related("externalWaits", openExternalWaits);

const unreadSubscriber =
  ({ ctx, teamId }: CircleChatScope) =>
  <T extends Query<"teamMessageBoardPostSubscriber", LiveSchema>>(q: T) =>
    q
      .where("hasUnreadActivity", "=", true)
      .where("notificationPreference", "!=", "muted")
      .whereExists("teamMember", (member) =>
        isActiveTeamMemberBySession(ctx)(member).where("teamId", "=", teamId),
      );

export const withCardSummary =
  (scope: CircleChatScope) =>
  <T extends Query<"conversationCard", LiveSchema>>(q: T) =>
    withCardPeople(q).related("post", (post) =>
      withPostCounts(post)
        .related("author", withActorIdentity)
        .related("currentDecision")
        .related("subscribers", unreadSubscriber(scope)),
    );

const needsAttention =
  ({ ctx, teamId }: CircleChatScope) =>
  ({ or, exists }: ExpressionBuilder<"conversationCard", LiveSchema>) =>
    or(
      exists(
        "members",
        (member) => member.where("memberId", "=", ctx.memberId).where("waitingOn", "=", true),
        { flip: true },
      ),
      exists("post", (post) => post.whereExists("subscribers", unreadSubscriber({ ctx, teamId }))),
    );

const withStatusHistory =
  (ctx: WithMemberId) =>
  <T extends Query<"conversationStatusChange", LiveSchema>>(q: T) =>
    q
      .orderBy("createdAt", "desc")
      .limit(CARD_STATUS_HISTORY_LIMIT)
      .related("toStatus")
      .related("card", (card) => card.related("externalWaits", externalWaitHistory))
      .related("actorMember", (member) => member.related("user").one())
      .related("whyMessage", (message) =>
        visibleComment(ctx)(message).related("author", withActorIdentity).related("streamEntry"),
      );

export const withCardDetail =
  (ctx: WithMemberId) =>
  <T extends Query<"conversationCard", LiveSchema>>(q: T) =>
    withCardPeople(q)
      .related("post", (post) =>
        withPostCounts(post)
          .related("author", withActorIdentity)
          .related("currentDecision")
          .related("latestDecisionRun")
          .related("memberAgentConversations", executeConversationsChip(ctx)),
      )
      .related("statusChanges", withStatusHistory(ctx))
      .related("agreedMessage", (message) =>
        visibleComment(ctx)(message).related("author", withActorIdentity).related("streamEntry"),
      );

const runningExecuteRun =
  (ctx: WithMemberId) =>
  <T extends Query<"memberAgentConversation", LiveSchema>>(q: T) => {
    const executeRuns = q.where("purpose", "=", "execute").where("parentId", "IS", null);

    return withConversationFilter("running", ctx)(accessibleAgentConversation(ctx)(executeRuns));
  };

interface ConversationsTabOptions extends CircleChatScope {
  readonly tab: ConversationsTab;
  readonly since: number | undefined;
}

export const inConversationsTab =
  ({ ctx, teamId, tab, since }: ConversationsTabOptions) =>
  (q: Query<"conversationCard", LiveSchema>) =>
    Match.value(tab).pipe(
      Match.when("all", () => q),
      Match.when("needsMe", () => q.where(needsAttention({ ctx, teamId }))),
      Match.when("agentWorking", () =>
        q.whereExists(
          "post",
          (post) => post.whereExists("memberAgentConversations", runningExecuteRun(ctx)),
          { flip: true },
        ),
      ),
      Match.when("doneSince", () =>
        q.where("phase", "=", "done").where("phaseChangedAt", ">=", since ?? 0),
      ),
      Match.exhaustive,
    );

export interface ConversationFilters {
  readonly phases?: ReadonlyArray<ConversationPhase>;
  readonly circleStatusIds?: ReadonlyArray<string>;
  readonly participant?: string;
  readonly search?: string;
}

export const withConversationFilters =
  ({ phases = [], circleStatusIds = [], participant, search }: ConversationFilters) =>
  (q: Query<"conversationCard", LiveSchema>) => {
    const byPhase = Array.isNonEmptyReadonlyArray(phases) ? q.where("phase", "IN", [...phases]) : q;
    const byStatus = Array.isNonEmptyReadonlyArray(circleStatusIds)
      ? byPhase.where("circleStatusId", "IN", [...circleStatusIds])
      : byPhase;
    const byParticipant =
      participant === undefined
        ? byStatus
        : byStatus.whereExists("members", (member) =>
            member.where("memberId", "=", participant).where("participant", "=", true),
          );

    if (search === undefined) return byParticipant;

    const pattern = ilikeContains(search);

    return byParticipant.where(({ or, cmp }) =>
      or(cmp("titleText", "ILIKE", pattern), cmp("whereStands", "ILIKE", pattern)),
    );
  };
